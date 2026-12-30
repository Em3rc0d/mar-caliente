"""Historial de NMME en Niño 1+2 con las mismas celdas de mar que usa Mar Caliente, e índice oficial de la NOAA."""
import json, re, sys, tempfile, time
from datetime import datetime, timezone
from pathlib import Path

import netCDF4
import numpy as np
import requests

S = requests.Session(); S.headers["User-Agent"] = "MarCaliente/0.1 (+https://github.com/Em3rc0d/mar-caliente)"
ROOT = "https://ftp.cpc.ncep.noaa.gov/NMME/realtime_anom/"
CELLS = json.loads((Path(__file__).parents[1] / "pipeline/marcaliente/nmme_cells.json").read_text())
MODELS = ["CanESM5", "CFSv2", "GEM5.2_NEMO", "NCAR_CCSM4", "NCAR_CESM1"]


def fetch(u):
    for _ in range(2):
        try:
            r = S.get(u, timeout=90)
            if r.status_code == 200: return r.content
            if r.status_code == 404: return None
        except requests.RequestException: pass
        time.sleep(3)
    raise OSError(u)


def index(a, la, lo):
    """a[..., lat, lon] → promedio ponderado de las celdas."""
    iy = {int(round(v)): i for i, v in enumerate(la)}; ix = {int(round(v)) % 360: i for i, v in enumerate(lo)}
    v = np.stack([a[..., iy[p], ix[q]] for p, q, _ in CELLS], -1); w = np.array([c[2] for c in CELLS])
    v = np.where(np.abs(v) > 400, np.nan, v)
    return np.nansum(v * w, -1) / np.where(np.isfinite(v), w, 0).sum(-1)


def nc(b):
    with tempfile.NamedTemporaryFile(suffix=".nc") as f:
        f.write(b); f.flush(); d = netCDF4.Dataset(f.name)
        v = d[max(d.variables, key=lambda n: d[n].ndim)]; dims = list(v.dimensions)
        iy = next(i for i, n in enumerate(dims) if "lat" in n.lower() or n.lower() == "y"); ix = next(i for i, n in enumerate(dims) if "lon" in n.lower() or n.lower() == "x")
        a = np.moveaxis(np.ma.filled(v[:].astype("f8"), np.nan), (iy, ix), (-2, -1))
        return np.squeeze(index(a, np.asarray(d[dims[iy]][:]), np.asarray(d[dims[ix]][:])))


out = {"hora": datetime.now(timezone.utc).isoformat(timespec="seconds"), "historial": {}, "formatos": {}, "absoluto": {}, "escenarios": {}}
out["oficial"] = fetch("https://www.cpc.ncep.noaa.gov/data/indices/sstoi.indices").decode()[-200 * 90:]
dirs = sorted(set(re.findall(r'href="(\d{10})/"', fetch(ROOT + "ENSMEAN/").decode())))
t0 = time.time()
for d in dirs[::-1]:
    if time.time() - t0 > 900: out["cortado"] = d; break
    ls = re.findall(r'href="([^"?/]+)"', fetch(f"{ROOT}ENSMEAN/{d}/").decode())
    c = [f for f in ls if "tmpsfc" in f and "NMME" in f and "anom" in f]
    out["formatos"][d[:6]] = c[:4]
    f = next((x for x in c if x.endswith(".nc")), None)
    if f:
        try: out["historial"][d[:6]] = np.round(nc(fetch(f"{ROOT}ENSMEAN/{d}/{f}"))[:9], 2).tolist()
        except Exception as e: out["historial"][d[:6]] = repr(e)[:200]
    time.sleep(.3)
for m in MODELS:
    try:
        out["absoluto"][m] = np.round(nc(fetch(f"{ROOT}ENSMEAN/2026120800/{m}.tmpsfc.202612.ENSMEAN.fcst.nc"))[:9], 2).tolist()
        out["escenarios"][m] = np.round(nc(fetch(f"{ROOT}{m}/2026120800/{m}.tmpsfc.202612.anom.nc")), 2).tolist()
    except Exception as e: out["absoluto"][m] = repr(e)[:200]
json.dump(out, open(sys.argv[1], "w"), ensure_ascii=False, default=str)
