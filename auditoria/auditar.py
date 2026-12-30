"""Auditoría independiente de las cifras publicadas.

No importa nada de `marcaliente`: vuelve a los archivos de la NOAA y recalcula con
otro código. Uso: python auditoria/auditar.py <carpeta de datos publicados> <salida.json>
"""
import hashlib
import json
import math
import random
import re
import sys
import threading
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

import netCDF4

S3 = "https://noaa-cdr-sea-surface-temp-optimum-interpolation-pds.s3.amazonaws.com/"
ERDDAP = "https://coastwatch.pfeg.noaa.gov/erddap/griddap/"
CRW = "https://coastwatch.noaa.gov/erddap/griddap/"
UA = {"User-Agent": "mar-caliente-auditoria/1.0 (+https://github.com/Em3rc0d/mar-caliente)"}
PUERTOS = {"tumbes": (-3.50, -80.60), "paita": (-5.09, -81.20), "chimbote": (-9.08, -78.65),
           "callao": (-12.06, -77.20), "pisco": (-13.71, -76.30), "ilo": (-17.64, -71.40)}
RADIO = 50.0
HOY = date(2026, 12, 28)
candado = threading.Lock()


def bajar(url, intentos=3, espera=60):
    for intento in range(intentos):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=espera) as r:
                return r.read()
        except Exception as e:
            if intento == intentos - 1 or getattr(e, "code", 0) == 404:
                raise


def km(a, b, c, d):
    """Distancia por ley esférica del coseno (el código principal usa haversine)."""
    a, b, c, d = map(math.radians, (a, b, c, d))
    x = math.sin(a) * math.sin(c) + math.cos(a) * math.cos(c) * math.cos(b - d)
    return 6371 * math.acos(max(-1, min(1, x)))


def celdas(puerto):
    """Centros de celda de OISST a 50 km o menos, contados en la grilla global."""
    la, lo = PUERTOS[puerto]
    out = []
    for i in range(720):
        lat = -89.875 + i * 0.25
        if abs(lat - la) > 1:
            continue
        for j in range(1440):
            lon = 0.125 + j * 0.25
            d = km(la, lo % 360, lat, lon)
            if d <= RADIO:
                out.append((i, j, lat, lon - 360, round(d, 1)))
    return out


CELDAS = {p: celdas(p) for p in PUERTOS}


def leer(d):
    """{variable: {(i, j): valor}} para las celdas de los puertos, con origen y huella."""
    base = f"{S3}data/v2.1/avhrr/{d:%Y%m}/oisst-avhrr-v02r01.{d:%Y%m%d}"
    crudo = origen = None
    for sufijo in (".nc", "_preliminary.nc"):
        try:
            crudo, origen = bajar(base + sufijo), base.rsplit("/", 1)[1] + sufijo
            break
        except Exception:
            continue
    if crudo is None:
        for ds in ("ncdcOisst21Agg", "ncdcOisst21NrtAgg"):
            q = f"%5B({d}T12:00:00Z)%5D%5B(0.0)%5D%5B(-19.875):(-1.875)%5D%5B(275.125):(292.875)%5D"
            try:
                b = bajar(f"{ERDDAP}{ds}.nc?" + ",".join(v + q for v in ("sst", "anom", "err")))
            except Exception:
                continue
            crudo, origen = b, ds
            break
    if crudo is None:
        return None
    with candado, netCDF4.Dataset("x.nc", memory=crudo) as nc:
        t = netCDF4.num2date(nc["time"][0], nc["time"].units, only_use_cftime_datetimes=True)
        if (t.year, t.month, t.day) != (d.year, d.month, d.day):
            return None
        lats = nc["lat" if "lat" in nc.variables else "latitude"][:]
        lons = nc["lon" if "lon" in nc.variables else "longitude"][:]
        fila = {round((float(v) + 89.875) / 0.25): k for k, v in enumerate(lats)}
        col = {round((float(v) - 0.125) / 0.25): k for k, v in enumerate(lons)}
        out = {}
        for var in ("sst", "anom", "err"):
            m = nc[var][0, 0]
            out[var] = {}
            for cs in CELDAS.values():
                for i, j, *_ in cs:
                    v = m[fila[i], col[j]]
                    if not getattr(v, "mask", False) and math.isfinite(float(v)):
                        out[var][i, j] = float(v)
    return {"v": out, "origen": origen, "sha256": hashlib.sha256(crudo).hexdigest()}


def media(valores):
    valores = list(valores)
    return sum(valores) / len(valores) if valores else None


def puerto(campo, p, var="sst"):
    return media(campo["v"][var][i, j] for i, j, *_ in CELDAS[p] if (i, j) in campo["v"][var])


def crw(d, p):
    """Producto independiente de la NOAA, 5 km (Coral Reef Watch)."""
    la, lo = PUERTOS[p]
    q = f"%5B({d}T12:00:00Z)%5D%5B({la + .5}):({la - .5})%5D%5B({lo - .5}):({lo + .5})%5D"
    filas = bajar(f"{CRW}noaacrwsstDaily.csv?analysed_sst{q}", 1, 45).decode().splitlines()[2:]
    v = []
    for f in filas:
        t, a, b, s = f.split(",")
        if t[:10] == str(d) and s != "NaN" and km(la, lo, float(a), float(b)) <= RADIO:
            v.append(float(s))
    return {"sst": media(v), "celdas": len(v)}


def guardar(r, salida):
    with open(salida, "w") as f:
        json.dump(r, f, ensure_ascii=False, indent=1)


def main(datos, salida):
    idx = json.load(open(f"{datos}/index.json"))
    ev = json.load(open(f"{datos}/events.json"))
    nor = json.load(open(f"{datos}/normals.json"))
    dias = {x["date"]: x for x in idx["days"]}
    r = {"revisado": str(HOY), "puertos": {}, "series": {}, "muestra": {}, "crw": {}}

    # 1. Normal recalculado: 30 años x 11 días alrededor del 28 de diciembre
    ventana = [date(a, 12, 28) + timedelta(days=k) for a in range(1991, 2021) for k in range(-5, 6)]
    # la base promedia por día del año, así que el 1-2 de enero pertenece a 1991-2020 y no a 2021
    ventana = [d if d.year <= 2020 else date(1991, d.month, d.day) for d in ventana]
    with ThreadPoolExecutor(16) as pool:
        campos = dict(zip(ventana, pool.map(leer, ventana)))
    r["ventana"] = {"pedidos": len(set(ventana)), "leidos": sum(c is not None for c in campos.values())}
    clave = {y: date(y, 12, 28) for y in (1982, 1997, 2016)}
    puntos = {y: campos.get(d) or leer(d) for y, d in clave.items()}
    hoy = leer(HOY)
    doy = (date(2000, 12, 28) - date(2000, 1, 1)).days
    for p in PUERTOS:
        por_celda = {}
        for i, j, lat, lon, d in CELDAS[p]:
            xs = [c["v"]["sst"][i, j] for c in campos.values() if c and (i, j) in c["v"]["sst"]]
            if xs:
                por_celda[i, j] = media(xs)
        normal = media(por_celda.values())
        por_anio = {}
        for d, c in campos.items():
            if c and d.month == 12 and d.day == 28:
                por_anio[d.year] = round(puerto(c, p), 2)
        r["puertos"][p] = {
            "celdas": [{"lat": lat, "lon": lon, "km": d, "mar": (i, j) in hoy["v"]["sst"],
                        "sst": hoy["v"]["sst"].get((i, j)), "normal": por_celda.get((i, j)) and round(por_celda[i, j], 2),
                        "err": hoy["v"]["err"].get((i, j))} for i, j, lat, lon, d in CELDAS[p]],
            "sst": round(puerto(hoy, p), 2), "normal": round(normal, 2),
            "anomalia": round(puerto(hoy, p) - normal, 2),
            "publicada": dias[str(HOY)]["coast"][p], "normal_publicado": nor[p][doy],
            "anom_noaa_1971_2000": round(puerto(hoy, p, "anom"), 2),
            "err_noaa": round(puerto(hoy, p, "err"), 2),
            "28dic_por_anio": por_anio,
            "eventos": {y: {"sst": round(puerto(c, p), 2), "anomalia": round(puerto(c, p) - normal, 2),
                            "publicada": ev[str(y)]["coast"][p][(clave[y] - date.fromisoformat(ev[str(y)]["start"])).days],
                            "err_noaa": round(puerto(c, p, "err"), 2), "anom_noaa": round(puerto(c, p, "anom"), 2),
                            "archivo": c["origen"], "sha256": c["sha256"]} for y, c in puntos.items()},
        }
    r["hoy"] = {"origen": hoy["origen"], "sha256": hoy["sha256"]}

    print("puertos listos", flush=True)

    # 2. Series publicadas: huecos, repeticiones y saltos
    series = {("2026", p): [(d, x["coast"][p]) for d, x in sorted(dias.items())] for p in PUERTOS}
    for y, e in ev.items():
        for p in PUERTOS:
            ini = date.fromisoformat(e["start"])
            series[y, p] = [(str(ini + timedelta(days=k)), v) for k, v in enumerate(e["coast"][p])]
    for (y, p), s in series.items():
        ok = [(date.fromisoformat(d), v) for d, v in s if v is not None]
        largo = (ok[-1][0] - ok[0][0]).days + 1
        racha = mejor = 1
        for a, b in zip(ok, ok[1:]):
            racha = racha + 1 if a[1] == b[1] else 1
            mejor = max(mejor, racha)
        salto = max((abs(b[1] - a[1]), str(b[0])) for a, b in zip(ok, ok[1:]) if (b[0] - a[0]).days == 1)
        r["series"][f"{y}-{p}"] = {"desde": str(ok[0][0]), "hasta": str(ok[-1][0]), "dias": len(ok), "faltan": largo - len(ok),
                                    "ceros_exactos": sum(v == 0 for _, v in ok), "racha_igual": mejor,
                                    "salto_max": round(salto[0], 2), "fecha_salto": salto[1]}

    # 3. Muestra al azar: SST original contra normal + anomalía publicadas
    azar = random.Random(20261230)
    fechas = {("2026", d) for d in azar.sample(sorted(dias), 15)}
    for y, e in ev.items():
        ini = date.fromisoformat(e["start"])
        fechas |= {(y, str(ini + timedelta(days=k))) for k in azar.sample(range(len(e["series"])), 15)}
    fechas = sorted(fechas)
    with ThreadPoolExecutor(12) as pool:
        leidos = list(pool.map(lambda f: leer(date.fromisoformat(f[1])), fechas))
    peor, n, malas, huellas = 0, 0, [], [0, 0]
    for (y, d), c in zip(fechas, leidos):
        if c is None:
            malas.append([d, "sin archivo"])
            continue
        if y == "2026" and dias[d]["stage"] == "final" and dias[d]["origin"] == "s3":
            huellas[1] += 1
            huellas[0] += dias[d]["sha256"] == c["sha256"]
        k = (date(2000, int(d[5:7]), int(d[8:])) - date(2000, 1, 1)).days
        for p in PUERTOS:
            a = dias[d]["coast"][p] if y == "2026" else ev[y]["coast"][p][(date.fromisoformat(d) - date.fromisoformat(ev[y]["start"])).days]
            dif = abs(puerto(c, p) - (nor[p][k] + a))
            n, peor = n + 1, max(peor, dif)
            if dif > 0.03:
                malas.append([d, p, round(dif, 3)])
    r["muestra"] = {"fechas": len(fechas), "comparaciones": n, "mayor_diferencia": round(peor, 3), "fallas": malas,
                    "huellas_iguales": huellas}

    print("muestra lista", flush=True)

    # 4. ¿Están todos los archivos de la base?
    def listar(am):
        x = bajar(f"{S3}?list-type=2&prefix=data/v2.1/avhrr/{am}/").decode()
        return re.findall(r"v02r01\.(\d{8})\.nc</Key>", x)
    with ThreadPoolExecutor(12) as pool:
        hay = {d for ds in pool.map(listar, [f"{a}{m:02d}" for a in range(1991, 2021) for m in range(1, 13)]) for d in ds}
    todos = {f"{date(1991, 1, 1) + timedelta(days=k):%Y%m%d}" for k in range(10958)}
    r["base"] = {"esperados": len(todos), "presentes": len(todos & hay), "faltan": sorted(todos - hay)}
    guardar(r, salida)
    print("base lista", flush=True)

    # 5. Producto independiente; puede no responder
    def comparar(p):
        try:
            return p, {str(d): crw(d, p) for d in (HOY, date(1997, 12, 28))}
        except Exception as e:
            return p, {"error": str(e)[:200]}
    with ThreadPoolExecutor(3) as pool:
        r["crw"] = dict(pool.map(comparar, PUERTOS))
    guardar(r, salida)


if __name__ == "__main__":
    main(*sys.argv[1:])
