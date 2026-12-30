"""Lluvia estimada por satélite (IMERG tardía) frente a estaciones en tierra (GHCN-Daily) en el Perú."""
import csv, io, json, sys, time
from datetime import date, datetime, timedelta, timezone

import numpy as np
import requests

S = requests.Session(); S.headers["User-Agent"] = "MarCaliente/0.1 (+https://github.com/Em3rc0d/mar-caliente)"
G = "https://noaa-ghcn-pds.s3.amazonaws.com/"
PERIODS = [(date(2023, 1, 1), date(2023, 5, 31)), (date(2025, 12, 1), date(2026, 12, 29))]
out = {"hora": datetime.now(timezone.utc).isoformat(timespec="seconds"), "estaciones": {}, "pares": {}}

last = {}
for l in S.get(G + "ghcnd-inventory.txt", timeout=120).text.splitlines():
    if l[:2] == "PE" and l[31:35] == "PRCP": last[l[:11]] = (int(l[36:40]), int(l[41:45]))
st = {}
for l in S.get(G + "ghcnd-stations.txt", timeout=120).text.splitlines():
    if l[:11] in last and last[l[:11]][1] >= 2023:
        st[l[:11]] = {"lat": float(l[12:20]), "lon": float(l[21:30]), "alt": float(l[31:37]), "nombre": l[41:71].strip(), "anos": last[l[:11]]}
print(len(last), "estaciones con lluvia,", len(st), "activas desde 2023")
for k, s in st.items():
    r = S.get(f"{G}csv/by_station/{k}.csv", timeout=90); s["estado"] = r.status_code
    obs = {}
    for row in csv.reader(io.StringIO(r.text)):
        if len(row) >= 7 and row[2] == "PRCP" and not row[5].strip():  # sin marca de calidad
            d = date(int(row[1][:4]), int(row[1][4:6]), int(row[1][6:]))
            if any(a <= d <= b for a, b in PERIODS): obs[d] = int(row[3]) / 10; s["origen"] = row[6]; s["hora_obs"] = row[7] if len(row) > 7 else ""
    s["dias"] = len(obs); s["ultimo"] = str(max(obs)) if obs else None; s["obs"] = obs
use = {k: s for k, s in st.items() if s["dias"] >= 20}
json.dump({**out, "estaciones": {k: {a: b for a, b in s.items() if a != "obs"} for k, s in st.items()}}, open(sys.argv[1], "w"), ensure_ascii=False)
if use:
    import dynamical_catalog, xarray as xr
    v = dynamical_catalog.open("nasa-imerg-analysis-late", chunks=None)["precipitation_surface"]
    out["trozos"] = str(v.encoding.get("preferred_chunks") or v.encoding.get("chunks"))
    ks = list(use); la = xr.DataArray([use[k]["lat"] for k in ks], dims="s"); lo = xr.DataArray([use[k]["lon"] for k in ks], dims="s")
    pts = v.sel(latitude=la, longitude=lo, method="nearest")
    t0 = time.time()
    for a, b in PERIODS:
        m = date(a.year, a.month, 1)
        while m <= b:
            n = date(m.year + (m.month == 12), m.month % 12 + 1, 1)
            t1 = np.datetime64(m) - np.timedelta64(24, "h"); t2 = np.datetime64(min(n, b + timedelta(days=1))) + np.timedelta64(24, "h")
            x = pts.sel(time=slice(t1, t2 - np.timedelta64(1, "m"))).transpose("time", "s").load()
            tt, vv = x.time.values.astype("datetime64[m]"), x.values * 1800
            print(m, vv.shape, round(time.time() - t0), "s", flush=True)
            d = m
            while d < min(n, b + timedelta(days=1)):
                for off in (-12, 0, 5, 12):  # posibles inicios del día de medición, en horas UTC
                    s0 = np.datetime64(d) + np.timedelta64(off, "h"); q = (tt >= s0) & (tt < s0 + np.timedelta64(24, "h"))
                    if q.sum() != 48: continue
                    mm = vv[q].sum(0)
                    for i, k in enumerate(ks):
                        if d in use[k]["obs"] and np.isfinite(mm[i]):
                            out["pares"].setdefault(k, {}).setdefault(str(d), [use[k]["obs"][d], {}])[1][str(off)] = round(float(mm[i]), 1)
                d += timedelta(days=1)
            m = n
out["estaciones"] = {k: {a: b for a, b in s.items() if a != "obs"} for k, s in st.items()}
json.dump(out, open(sys.argv[1], "w"), ensure_ascii=False)
