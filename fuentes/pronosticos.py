"""Pronóstico de los modelos NMME para Niño 1+2, y cuánto acertaron desde enero de 2026."""
import json, sys, tempfile
from datetime import datetime, timezone

import netCDF4
import numpy as np
import requests

S = requests.Session(); S.headers["User-Agent"] = "MarCaliente/0.1 (+https://github.com/Em3rc0d/mar-caliente)"
ROOT = "https://ftp.cpc.ncep.noaa.gov/NMME/realtime_anom/"
MODELS = ["CanESM5", "CFSv2", "GEM5.2_NEMO", "NCAR_CCSM4", "NCAR_CESM1"]


def read(url, detail=False):
    r = S.get(url, timeout=120)
    if r.status_code != 200:
        return {"estado": r.status_code}
    with tempfile.NamedTemporaryFile(suffix=".nc") as f:
        f.write(r.content); f.flush()
        d = netCDF4.Dataset(f.name)
        name = max(d.variables, key=lambda n: d[n].ndim); v = d[name]
        dims = v.dimensions; axis = lambda *k: next(i for i, n in enumerate(dims) if any(x in n.lower() for x in k))
        iy, ix = axis("lat", "y"), axis("lon", "x")
        la, lo = np.asarray(d[dims[iy]][:]), np.asarray(d[dims[ix]][:]) % 360
        a = np.ma.filled(v[:].astype("f8"), np.nan); a[np.abs(a) > 60] = np.nan
        a = np.moveaxis(a, (iy, ix), (-2, -1)); rest = [n for i, n in enumerate(dims) if i not in (iy, ix)]
        # Solo mar: tmpsfc también trae tierra. Caja Niño 1+2 (90-80°O) sin la columna costera de 81-80°O al sur de 3°S.
        box = (la >= -10) & (la <= 0); b = a[..., box, :][..., (lo >= 270) & (lo <= 279)]
        w = np.cos(np.radians(la[box]))[:, None] * np.ones(b.shape[-1])
        m = np.nansum(b * w, (-2, -1)) / np.sum(np.where(np.isfinite(b), w, 0), (-2, -1))
        out = {"dims": dict(zip(rest, m.shape)), "valores": np.round(m, 2).tolist()}
        if detail:
            out |= {"variable": name, "unidades": getattr(v, "units", None), "atributos": {k: str(getattr(d, k))[:200] for k in d.ncattrs()},
                    "ejes": {n: [getattr(d[n], "units", None), np.asarray(d[n][:12]).tolist()] for n in rest if n in d.variables}}
        return out


out = {"hora": datetime.now(timezone.utc).isoformat(timespec="seconds"), "diciembre": {}, "pasados": {}}
for m in MODELS:
    try: out["diciembre"][m] = read(f"{ROOT}{m}/2026120800/{m}.tmpsfc.202612.anom.nc", True)
    except Exception as e: out["diciembre"][m] = {"error": repr(e)[:300]}
for k in range(1, 13):
    for m in ["NMME", *MODELS]:
        s = f"2026{k:02d}"
        try: out["pasados"].setdefault(s, {})[m] = read(f"{ROOT}ENSMEAN/{s}0800/{m}.tmpsfc.{s}.ENSMEAN.anom.nc", k == 12 and m == "NMME")
        except Exception as e: out["pasados"].setdefault(s, {})[m] = {"error": repr(e)[:200]}
json.dump(out, open(sys.argv[1], "w"), ensure_ascii=False, default=str)
