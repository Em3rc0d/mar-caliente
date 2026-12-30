import argparse
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict
from datetime import date, datetime, timedelta, timezone

from pathlib import Path

import numpy as np

from . import checks, grid, source
from .climatology import Accumulator, Base
from .store import Store, encode, summary, write_json
from .update import update, window_start


def months_back(today: date, days: int):
    start = today - timedelta(days=days)
    y, m = start.year, start.month
    while (y, m) <= (today.year, today.month):
        yield y, m
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)


def probe(today: date) -> dict:
    remote = [r for ym in months_back(today, 40) for r in source.list_remote(*ym)]
    newest = max(remote, key=lambda r: (r.date, r.stage == "final"))
    finals = [r.date for r in remote if r.stage == "final"]
    sst, origin, sha = source.fetch(newest)
    return {
        "consultado": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "ultimo_dia": str(newest.date), "etapa": newest.stage, "origen": origin, "sha256": sha,
        "retraso_dias": (today - newest.date).days,
        "ultimo_final": str(max(finals)) if finals else None,
        "nino12_sst": round(grid.nino12(sst), 2),
        "costa_sst": {k: v and round(v, 2) for k, v in grid.coast_values(sst).items()},
        "costa_celdas": grid.coast_cells(sst),
        "rango": [round(float(np.nanmin(sst)), 2), round(float(np.nanmax(sst)), 2)],
        "celdas_mar": int(np.isfinite(sst).sum()),
    }


def fetch_many(days, workers=16):
    """(día, SST o None, [archivo, origen, sha256] o error) en orden, sin acumular archivos en memoria."""
    def one(d):
        try:
            sst, origin, sha = source.fetch(source.Remote(d, "final", source.key_for(d), ""))
            return d, sst, [source.key_for(d).rsplit("/", 1)[1], origin, sha]
        except source.BadFile as e:
            return d, None, str(e)
    with ThreadPoolExecutor(workers) as pool:
        for i in range(0, len(days), workers * 4):
            yield from pool.map(one, days[i:i + workers * 4])


def day_range(start: date, end: date, step=1) -> list[date]:
    return [start + timedelta(days=i) for i in range(0, (end - start).days + 1, step)]


def climatology(out: Path) -> dict:
    acc, missing = Accumulator(), []
    for d, sst, _ in fetch_many(day_range(date(1991, 1, 1), date(2020, 12, 31))):
        if sst is None:
            missing.append(str(d))
        else:
            acc.add(d, sst)
        if d.month == d.day == 1:
            print("procesando", d.year, file=sys.stderr, flush=True)
    base = Base(acc.finish(), acc.max_jump())
    base.save(out)
    return {"dias": len(acc.nino12), "faltantes": missing, "salto_maximo": round(base.max_jump, 3)}


EVENTS = {
    "1982": (date(1982, 1, 1), date(1983, 8, 31)),
    "1997": (date(1997, 1, 1), date(1998, 8, 31)),
    "2016": (date(2016, 12, 1), date(2017, 8, 31)),
}


def events(base: Base, root: Path) -> dict:
    out, sources = {}, {}
    for name, (start, end) in EVENTS.items():
        folder = root / "events" / name
        folder.mkdir(parents=True, exist_ok=True)
        frames, series = [], []  # las series son diarias; las capas, cada 5 días
        coast = {place: [] for place in grid.COAST}
        for d, sst, info in fetch_many(day_range(start, end)):
            if sst is None:
                series.append(None)
                for values in coast.values():
                    values.append(None)
                continue
            sources[str(d)] = info
            anom = base.anomaly(sst, d)
            day = summary(anom)
            series.append(day["nino12"])
            for place, values in coast.items():
                values.append(day["coast"][place])
            if (d - start).days % 5:
                continue
            (folder / f"{d}.png").write_bytes(encode(anom))
            frames.append({"date": str(d), "layer": f"events/{name}/{d}.png", **day})
        out[name] = {"start": str(start), "end": str(end), "series": series, "coast": coast, "frames": frames}
    write_json(root / "events" / "fuentes.json", sources)
    write_json(root / "events.json", out)
    return {k: len(v["frames"]) for k, v in out.items()}


def write_normals(base: Base, root: Path) -> dict:
    """Temperatura normal por lugar y día del año: temperatura = normal + anomalía."""
    out = {place: [] for place in ("norte", *grid.COAST)}
    for i in range(366):
        normal = base.normal(i)
        out["norte"].append(round(grid.nino12(normal), 2))
        for place, v in grid.coast_values(normal).items():
            out[place].append(None if v is None else round(v, 2))
    root.mkdir(parents=True, exist_ok=True)
    write_json(root / "normals.json", out)
    return out


def run_update(root: Path, base: Base, now: datetime, accept) -> dict:
    today = now.date()
    start = window_start(Store(root).days)
    remote = [r for ym in months_back(today, (today - start).days) for r in source.list_remote(*ym)]
    remote += source.missing_from_copy(remote, start)
    report = update(root, base, remote, now, accept=accept)
    write_normals(base, root)
    return {**asdict(report), "changed": report.changed}


def run_check(root: Path, approved: Path) -> dict:
    """Cada fuente se revisa por separado: si una falla, la otra igual informa."""
    known = json.loads(approved.read_text())
    out = {"cpc_drift": None, "cpc_alert": False, "enfen": None, "enfen_new": False, "errors": {}}
    try:
        weeks = checks.parse_cpc(source._get(checks.CPC_URL).decode())
        if not weeks:
            raise ValueError("la tabla semanal no tiene el formato esperado")
        drift = checks.cpc_drift({d: e["nino12"] for d, e in Store(root).days.items()}, weeks)
        out["cpc_drift"] = drift and round(drift, 2)
        out["cpc_alert"] = drift is not None and abs(drift) > checks.DRIFT_LIMIT
    except (OSError, ValueError) as e:
        out["errors"]["cpc"] = str(e)
    try:
        seen = checks.latest_enfen(source._get(checks.ENFEN_URL).decode(errors="replace"))
        if seen is None:
            raise ValueError("la página no muestra ningún comunicado")
        out["enfen"] = f"{seen[0]}-{seen[1]}"
        out["enfen_new"] = (seen[1], seen[0]) > (known["year"], known["number"])
    except (OSError, ValueError) as e:
        out["errors"]["enfen"] = str(e)
    return out


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="marcaliente")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("probe", help="revisar qué hay hoy en la fuente")
    c = sub.add_parser("climatology", help="calcular la base 1991-2020")
    c.add_argument("--out", type=Path, required=True)
    for name in ("events", "update"):
        c = sub.add_parser(name)
        c.add_argument("--base", type=Path, required=True)
        c.add_argument("--root", type=Path, required=True)
    c.add_argument("--accept", type=date.fromisoformat, action="append", default=[])
    c = sub.add_parser("check")
    c.add_argument("--root", type=Path, required=True)
    c.add_argument("--approved", type=Path, required=True)
    a = p.parse_args(argv)
    now = datetime.now(timezone.utc)
    if a.cmd == "probe":
        out = probe(now.date())
    elif a.cmd == "climatology":
        out = climatology(a.out)
    elif a.cmd == "events":
        out = events(Base.load(a.base), a.root)
    elif a.cmd == "update":
        out = run_update(a.root, Base.load(a.base), now, frozenset(a.accept))
    else:
        out = run_check(a.root, a.approved)
    print(json.dumps(out, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
