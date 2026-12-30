import argparse
import json
import sys
from datetime import date, datetime, timedelta, timezone

import numpy as np

from . import grid, source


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


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="marcaliente")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("probe", help="revisar qué hay hoy en la fuente")
    a = p.parse_args(argv)
    today = datetime.now(timezone.utc).date()
    if a.cmd == "probe":
        print(json.dumps(probe(today), indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
