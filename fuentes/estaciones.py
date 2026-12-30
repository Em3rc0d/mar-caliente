"""Lluvia estimada por satélite (IMERG tardía) frente a estaciones en tierra (GHCN-Daily) en el Perú."""
import csv, io, json, sys, time
from datetime import date, datetime, timedelta, timezone

import numpy as np
import requests

S = requests.Session(); S.headers["User-Agent"] = "MarCaliente/0.1 (+https://github.com/Em3rc0d/mar-caliente)"
G = "https://noaa-ghcn-pds.s3.amazonaws.com/"
PERIODS = [(date(2023, 1, 1), date(2023, 5, 31)), (date(2026, 11, 1), date(2026, 12, 28))]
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
use = {k: s for k, s in st.items() if s["dias"] >= 8}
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


# Aeropuertos en noviembre y diciembre de 2026: ¿reportaron lluvia ese día? (archivo de METAR de Iowa State)
from urllib import robotparser
AIR = {"SPME": (-3.553, -80.381), "SPYL": (-4.577, -81.254), "SPUR": (-5.206, -80.616), "SPHI": (-6.787, -79.828), "SPRU": (-8.081, -79.109),
       "SPEO": (-9.150, -78.524), "SPJC": (-12.022, -77.114), "SPSO": (-13.745, -76.220), "SPJR": (-7.139, -78.489), "SPZO": (-13.536, -71.939)}
I = "https://mesonet.agron.iastate.edu/"
rob = S.get(I + "robots.txt", timeout=60); rp = robotparser.RobotFileParser(); rp.parse(rob.text.splitlines())
out["aeropuertos"] = {"robots": rob.status_code, "datos": {}}
ks = list(AIR); pts = v.sel(latitude=xr.DataArray([AIR[k][0] for k in ks], dims="s"), longitude=xr.DataArray([AIR[k][1] for k in ks], dims="s"), method="nearest")
x = pts.sel(time=slice(np.datetime64("2026-11-01"), np.datetime64("2026-12-29T04:59"))).transpose("time", "s").load()
tt, vv = x.time.values.astype("datetime64[m]"), x.values * 1800
for i, k in enumerate(ks):
    u = f"{I}cgi-bin/request/asos.py?station={k}&data=wxcodes&data=metar&year1=2026&month1=11&day1=1&year2=2026&month2=12&day2=29&tz=UTC&format=onlycomma&latlon=no&missing=M&trace=T&report_type=3&report_type=4"
    if not rp.can_fetch(S.headers["User-Agent"], u): out["aeropuertos"]["datos"][k] = "robots no permite"; continue
    r = S.get(u, timeout=120); rows = list(csv.DictReader(io.StringIO(r.text))); days = {}
    for q in rows:
        t = datetime.strptime(q["valid"], "%Y-%m-%d %H:%M"); w = q["wxcodes"].split()
        lima = str((t - timedelta(hours=5)).date()); e = days.setdefault(lima, [0, 0, 0])
        e[0] += 1; e[1] += any("RA" in c or "DZ" in c or "SH" in c for c in w if not c.startswith("VC")); e[2] += any("+" in c or "TS" in c for c in w if not c.startswith("VC"))
    res = {}
    for d, e in days.items():
        s0 = np.datetime64(d) + np.timedelta64(5, "h"); q = (tt >= s0) & (tt < s0 + np.timedelta64(24, "h"))
        if q.sum() == 48 and np.isfinite(vv[q, i]).all(): res[d] = [*e, round(float(vv[q, i].sum()), 1)]
    out["aeropuertos"]["datos"][k] = {"estado": r.status_code, "reportes": len(rows), "dias": res}
    time.sleep(3)
out["estaciones"] = {k: {a: b for a, b in s.items() if a != "obs"} for k, s in st.items()}
json.dump(out, open(sys.argv[1], "w"), ensure_ascii=False)
