"""Prueba de fuentes: una visita por dirección, respetando robots.txt.

Solo guarda estructura y totales. Nunca filas de personas: el repositorio es público.
"""
import collections, io, json, re, sys, time, traceback
from datetime import datetime, timezone
from urllib import robotparser
from urllib.parse import urljoin, urlsplit

import requests

UA = "MarCaliente/0.1 (+https://github.com/Em3rc0d/mar-caliente)"
S = requests.Session(); S.headers["User-Agent"] = UA
_robots = {}
PLACES = {"tumbes": (-3.57, -80.46), "piura": (-5.19, -80.63), "chiclayo": (-6.77, -79.84), "chimbote": (-9.07, -78.59),
          "lima": (-12.05, -77.04), "pisco": (-13.71, -76.20), "ilo": (-17.64, -71.34)}


def allowed(url):
    host = "{0.scheme}://{0.netloc}".format(urlsplit(url))
    if host not in _robots:
        rp = robotparser.RobotFileParser()
        try:
            r = S.get(host + "/robots.txt", timeout=(15, 20))
            html = "<html" in r.text[:500].lower()
            rp.parse([] if r.status_code >= 400 or html else r.text.splitlines())
            _robots[host] = (rp, r.status_code)
        except requests.RequestException as e:
            _robots[host] = (None, type(e).__name__)
    rp, state = _robots[host]
    if isinstance(state, int) and state >= 500:  # RFC 9309: si robots.txt falla en el servidor, no se entra
        return False, state
    return (rp is None or rp.can_fetch(UA, url)), state


def get(url, limit=60_000_000, **kw):
    ok, state = allowed(url)
    out = {"url": url, "robots": state, "permitido": ok}
    if not ok:
        return out, b""
    t = time.time()
    try:
        with S.get(url, timeout=(20, 45), stream=True, **kw) as r:
            body = b""
            for part in r.iter_content(1 << 16):
                body += part
                if len(body) > limit or time.time() - t > 150:
                    out["cortado"] = True
                    break
            out |= {"estado": r.status_code, "tipo": r.headers.get("content-type"), "tamano": r.headers.get("content-length"),
                    "modificado": r.headers.get("last-modified"), "final": r.url}
    except requests.RequestException as e:
        out["error"] = f"{type(e).__name__}: {str(e)[:160]}"; body = b""
    out |= {"bytes": len(body), "segundos": round(time.time() - t, 1)}
    time.sleep(1)
    return out, body


def text(b): return b.decode("utf-8", "replace")


def rain():
    import dynamical_catalog
    import numpy as np
    out = {}
    for name in ("nasa-imerg-analysis-early", "nasa-imerg-analysis-late"):
        t = time.time()
        try:
            ds = dynamical_catalog.open(name, chunks=None)
            v = ds["precipitation_surface"]
            last = ds.time.values[-1]
            box = v.isel(time=slice(-48, None)).sel(latitude=slice(2, -20), longitude=slice(-84, -68))
            if not box.latitude.size:
                box = v.isel(time=slice(-48, None)).sel(latitude=slice(-20, 2), longitude=slice(-84, -68))
            box = box.load()
            mm = box * 1800
            tot = mm.sum("time", skipna=True)
            out[name] = {"ultimo": str(last), "retraso_h": round((np.datetime64("now") - last) / np.timedelta64(1, "h"), 1),
                "forma": dict(box.sizes), "trozos": str(v.encoding.get("chunks")), "faltan": round(float(box.isnull().mean()), 4),
                "medias_horas_incompletas": int((box.isnull().mean(("latitude", "longitude")) > 0).sum()),
                "mm_24h": {k: round(float(tot.sel(latitude=a, longitude=o, method="nearest")), 1) for k, (a, o) in PLACES.items()},
                "max_24h": round(float(tot.max()), 1), "atributos": {k: str(x)[:300] for k, x in ds.attrs.items()}}
        except Exception as e:
            out[name] = {"error": f"{type(e).__name__}: {str(e)[:400]}"}
        out[name]["segundos"] = round(time.time() - t, 1)
    return out


def compare_rain():
    """Mismas 24 horas en la versión rápida y en la tardía."""
    import dynamical_catalog
    a, b = (dynamical_catalog.open(f"nasa-imerg-analysis-{n}", chunks=None)["precipitation_surface"] for n in ("early", "late"))
    end = b.time.values[-1]
    out = {"fin": str(end)}
    for n, v in (("rapida", a), ("tardia", b)):
        w = v.sel(time=slice(None, end)).isel(time=slice(-48, None))
        out[n] = {k: round(float((w.sel(latitude=y, longitude=x, method="nearest").load() * 1800).sum()), 1) for k, (y, x) in PLACES.items()}
    return out


def senamhi():
    root = "https://idesep.senamhi.gob.pe/geoserver/"
    info, b = get(root + "ows?service=WFS&version=1.0.0&request=GetCapabilities")
    h = text(b); names = re.findall(r"<Name>([^<]+)</Name>", h)
    num = sorted({int(m[1]) for n in names if (m := re.fullmatch(r"g_100_01:aviso(\d+)", n))})
    info |= {"acceso": re.findall(r"<(Fees|AccessConstraints|Abstract)>([^<]{1,300})", h)[:6], "numeros": [num[0], num[-1], len(num)] if num else [],
             "ultimos": num[-6:], "espacios": dict(collections.Counter(n.split(":")[0] for n in names).most_common(12)),
             "otras": [n for n in names if re.search("avis|lluv|prec|temp", n, re.I) and not re.search(r"aviso\d+$", n)][:30]}
    out = {"idesep": info}
    for layer in ("g_aviso:view_aviso", "g_prono_pp_24h:view_aviso24h", "g_dbphisis:aviso_hidro_pub"):
        i, b = get(root + f"ows?service=WFS&version=1.0.0&request=GetFeature&typeName={layer}&outputFormat=application/json", limit=80_000_000)
        try:
            f = json.loads(b)["features"]
            rows = [{k: str(v)[:140] for k, v in x["properties"].items()} for x in f]
            i["elementos"] = len(f); i["campos"] = list(rows[0]) if rows else []
            i["valores"] = {k: collections.Counter(r[k] for r in rows).most_common(14) for k in i["campos"]}
            i["muestra"] = rows[-3:]
            from shapely.geometry import Point, shape
            geo = [(shape(x["geometry"]), r) for x, r in zip(f, rows) if x["geometry"]]
            i["por_lugar"] = {k: [r for g, r in geo if g.geom_type.endswith("Polygon") and g.buffer(0).covers(Point(o, a))][-6:] for k, (a, o) in PLACES.items()}
        except Exception as e: i["lectura"] = f"{type(e).__name__}: {str(e)[:150]} | {text(b)[:250]}"
        out[layer] = i
    return out


def dengue():
    out = {}
    for k, u in {"sala": "https://www.dge.gob.pe/sala-situacional-dengue/", "salas": "https://www.dge.gob.pe/portalnuevo/sala-de-situacion/",
                 "tablero": "https://app7.dge.gob.pe/maps2/sala_diaria_dengue.html"}.items():
        info, b = get(u); h = text(b)
        info["enlaces"] = sorted({x for x in re.findall(r"(?:href|src)=[\"']([^\"']+)", h) if re.search(r"dengue|SE\d\d|app\d|powerbi|shiny|\.csv|\.xls", x, re.I)})[:30]
        out[k] = info
    import pypdf
    hay = None
    for w in range(51, 41, -1):
        u = f"https://www.dge.gob.pe/portal/docs/vigilancia/sala/2026/SE{w}/dengue.pdf"
        i, b = get(u, limit=4)  # solo cabeceras y primeros bytes
        i["es_pdf"] = b[:4] == b"%PDF"; out[f"pdf_se{w}"] = i
        if i["es_pdf"] and not hay: hay = (w, u)
    if hay:
        i, b = get(hay[1]); i["completo"] = b.rstrip().endswith(b"%%EOF")
        if i["completo"]:
            t = "\n".join(p.extract_text() or "" for p in pypdf.PdfReader(io.BytesIO(b)).pages)
            i["texto"] = re.sub(r"[ \t]+", " ", t)[:3500]
        out["pdf_elegido"] = {"semana": hay[0], **i}
    return out


def air():
    ids = "SPME,SPYL,SPUR,SPHI,SPEO,SPRU,SPJC,SPSO,SPLO"
    out = {}
    info, b = get("https://aviationweather.gov/api/data/metar?ids=" + ids + "&format=json&hours=24")
    if info.get("estado") != 200:
        out["metar_anterior"] = info
        info, b = get("https://aviationweather.gov/api/site/metar?ids=" + ids + "&format=json")
    try:
        rows = json.loads(b); info["claves"] = list(rows[0]) if rows else []
        by = collections.defaultdict(list)
        for r in rows: by[r.get("icaoId") or r.get("id")].append((r.get("reportTime") or r.get("obsTime"), r.get("temp")))
        info["estaciones"] = {k: {"n": len(v), "ultimo": max(v, key=lambda x: str(x[0])), "min": min((t for _, t in v if t is not None), default=None),
                                  "max": max((t for _, t in v if t is not None), default=None)} for k, v in by.items()}
    except (ValueError, KeyError, TypeError) as e: info["lectura"] = f"{type(e).__name__}: {text(b)[:200]}"
    out["metar"] = info
    return out


result = {"hora": datetime.now(timezone.utc).isoformat(timespec="seconds")}
for f in (senamhi, dengue, air):
    try: result[f.__name__] = f()
    except Exception: result[f.__name__] = {"fallo": traceback.format_exc()[-900:]}
    json.dump(result, open(sys.argv[1], "w"), ensure_ascii=False, indent=1, default=str)
