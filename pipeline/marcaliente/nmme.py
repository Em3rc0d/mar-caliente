"""Baja el pronóstico mensual NMME de la NOAA. Guarda lo ya bajado: cada emisión se pide una sola vez."""
import json
import re
import tempfile
from importlib import resources

import netCDF4
import numpy as np

from . import source
from .forecast import BadForecast

ROOT = "https://ftp.cpc.ncep.noaa.gov/NMME/realtime_anom/"
OFFICIAL = "https://www.cpc.ncep.noaa.gov/data/indices/sstoi.indices"
MIN_MODELS = 4


def _data(name):
    return json.loads(resources.files(__package__).joinpath(name).read_text())


def seed() -> dict:
    """Historial desde abril de 2018, bajado una vez el 30 de diciembre de 2026."""
    return _data("nmme_seed.json")


def nino12(raw: bytes) -> np.ndarray:
    """NetCDF de 1° → promedio de las celdas de mar de Niño 1+2; quedan las dimensiones de escenario y mes."""
    with tempfile.NamedTemporaryFile(suffix=".nc") as f:
        f.write(raw)
        f.flush()
        try:
            with netCDF4.Dataset(f.name) as d:
                v = d[max(d.variables, key=lambda n: d[n].ndim)]
                names = [n.lower() for n in v.dimensions]
                iy = next(i for i, n in enumerate(names) if n.startswith("lat") or n == "y")
                ix = next(i for i, n in enumerate(names) if n.startswith("lon") or n == "x")
                la, lo = np.asarray(d[v.dimensions[iy]][:]), np.asarray(d[v.dimensions[ix]][:]) % 360
                a = np.moveaxis(np.ma.filled(v[:].astype("f8"), np.nan), (iy, ix), (-2, -1))
        except (OSError, StopIteration, IndexError) as e:
            raise BadForecast(f"archivo ilegible: {e}") from e
    rows, cols = {int(round(x)): i for i, x in enumerate(la)}, {int(round(x)) % 360: i for i, x in enumerate(lo)}
    cells = _data("nmme_cells.json")
    try:
        v = np.stack([a[..., rows[p], cols[q]] for p, q, _ in cells], -1)
    except KeyError as e:
        raise BadForecast("la malla no es la esperada") from e
    w = np.array([c[2] for c in cells])
    v = np.where(np.abs(v) > 60, np.nan, v)
    ok = np.where(np.isfinite(v), w, 0).sum(-1)
    if (ok < w.sum() * 0.9).any():
        raise BadForecast("faltan celdas de mar")
    return np.squeeze(np.nansum(v * w, -1) / ok)


def parse_official(text: str) -> dict[str, float]:
    out = {}
    for line in text.splitlines():
        p = line.split()
        if len(p) == 10 and p[0].isdigit() and p[1].isdigit():
            out[f"{p[0]}-{int(p[1]):02d}"] = float(p[3])
    if len(out) < 400 or max(map(abs, out.values())) > 10:
        raise BadForecast("la tabla mensual de la NOAA no tiene el formato esperado")
    return out


def refresh(state: dict, get=source._get) -> tuple[dict, bool]:
    """Añade las emisiones que falten. Si una está a medias, se deja para la próxima corrida."""
    links = lambda u: re.findall(r'href="([^"?/]+)/?"', get(u).decode("utf-8", "replace"))
    known = max(state["past"])
    new = sorted(d for d in links(ROOT + "ENSMEAN/") if re.fullmatch(r"\d{10}", d) and f"{d[:4]}-{d[4:6]}" > known)
    changed = False
    for d in new:
        ym, month = d[:6], f"{d[:4]}-{d[4:6]}"
        files = links(f"{ROOT}ENSMEAN/{d}/")
        tail = f".tmpsfc.{ym}.ENSMEAN.anom.nc"
        models = sorted(f[:-len(tail)] for f in files if f.endswith(tail) and not f.startswith("NMME"))
        if f"NMME{tail}" not in files or len(models) < MIN_MODELS:
            break
        mean = nino12(get(f"{ROOT}ENSMEAN/{d}/NMME{tail}"))[:9]
        members = {}
        for m in models:
            v = np.atleast_2d(nino12(get(f"{ROOT}{m}/{d}/{m}.tmpsfc.{ym}.anom.nc")))[:, :9]
            members[m] = np.round(v, 2).tolist()
        state = {"past": {**state["past"], month: np.round(mean, 2).tolist()}, "issued": month, "scenarios": members}
        changed = True
    return state, changed
