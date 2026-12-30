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
                if len(body) > limit or time.time() - t > 90:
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
                "faltan_por_media_hora": [round(float(x), 2) for x in box.isnull().mean(("latitude", "longitude")).values],
                "mm_24h": {k: round(float(tot.sel(latitude=a, longitude=o, method="nearest")), 1) for k, (a, o) in PLACES.items()},
                "max_24h": round(float(tot.max()), 1), "atributos": {k: str(x)[:300] for k, x in ds.attrs.items()}}
        except Exception as e:
            out[name] = {"error": f"{type(e).__name__}: {str(e)[:400]}"}
        out[name]["segundos"] = round(time.time() - t, 1)
    return out


def senamhi():
    out = {}
    for k, u in {
        "avisos_observatorio": "https://observatorio.senamhi.gob.pe/avisos/avisos-meteorologicos",
        "lluvia_24h": "https://observatorio.senamhi.gob.pe/avisos/aviso-lluvias-intensas-24h",
        "datos": "https://observatorio.senamhi.gob.pe/investigadores/datos",
        "avisos_web": "https://www.senamhi.gob.pe/?p=aviso-meteorologico",
        "idesep": "https://idesep.senamhi.gob.pe/geoserver/ows?service=WFS&version=1.0.0&request=GetCapabilities",
    }.items():
        info, b = get(u); h = text(b)
        info["avisos_en_texto"] = sorted(set(re.findall(r"Aviso N\.?\s*°?\s*\d+ de \d{4}", re.sub(r"<[^>]+>", " ", h))))[:12]
        info["pistas"] = sorted(set(re.findall(r"[\"'(]((?:https?://|/)[^\"'() ]*(?:api|json|geojson|csv|wfs|wms|terminos|condiciones|licen)[^\"'() ]*)", h, re.I)))[:25]
        if k == "idesep": info["capas_aviso"] = [n for n in re.findall(r"<Name>([^<]+)</Name>", h) if re.search("avis|lluv|prec", n, re.I)][:40]
        out[k] = info
    return out


def dengue():
    import openpyxl
    out = {}
    base = "https://app7.dge.gob.pe/maps2/sala_diaria_dengue.html"
    info, b = get(base); h = text(b)
    info["titulos"] = [re.sub(r"\s+", " ", re.sub("<[^>]+>", "", x)).strip()[:160] for x in re.findall(r"<h[1-4][^>]*>(.*?)</h[1-4]>", h, re.S)][:25]
    info["actualizado"] = sorted(set(re.findall(r"[^<>\"]{0,80}(?:actualiza|corte|SE\s?\d\d?)[^<>\"]{0,80}", h[:3_000_000], re.I)), key=len)[:15]
    info["scripts_json"] = [{"id": i[:60], "bytes": len(j), "claves": list(json.loads(j))[:20] if j.strip().startswith("{") else None}
                            for i, j in re.findall(r"<script[^>]*application/json[^>]*?(?:data-for|id)=\"([^\"]*)\"[^>]*>(.*?)</script>", h, re.S)[:15]]
    links = re.findall(r"(?:href|src)=\"([^\"]+\.(?:xlsx?|csv|json))\"", h, re.I)
    info["enlaces"] = links[:10]
    info["libros"] = []
    import base64
    books = [("incrustado", base64.b64decode(x)) for x in re.findall(r"base64,(UEsDB[A-Za-z0-9+/=]+)", h)]
    for name, data in books[:6]:
        wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        for ws in wb:
            rows = ws.iter_rows(values_only=True)
            heads = [[str(c)[:40] if c is not None else None for c in r] for _, r in zip(range(1), rows)]
            info["libros"].append({"origen": name, "hoja": ws.title, "filas": ws.max_row, "encabezado": heads})
    out["tablero_diario"] = info
    page = "https://www.datosabiertos.gob.pe/dataset/vigilancia-epidemiol%C3%B3gica-de-dengue"
    info, b = get(page); h = text(b)
    csvs = sorted({urljoin(page, x) for x in re.findall(r"href=\"([^\"]+\.csv)\"", h)})
    info["csv"] = csvs; info["licencia"] = re.findall(r"rel=\"license\"[^>]*>([^<]+)|(https?://[^\"]*(?:licen|commons)[^\"]*)", h)[:4]
    out["datos_abiertos"] = info
    if csvs:
        info, b = get(csvs[-1], limit=200_000_000)
        lines = b.decode("utf-8-sig", "replace").splitlines()
        if len(lines) > 1:
            sep = ";" if lines[0].count(";") > lines[0].count(",") else ","
            cols = [c.strip('" ').lower() for c in lines[0].split(sep)]; info["columnas"] = cols
            yr = next((i for i, c in enumerate(cols) if c in ("ano", "año")), None)
            if yr is not None:
                info["casos_por_ano"] = dict(sorted(collections.Counter(p[yr].strip('"') for l in lines[1:] if len(p := l.split(sep)) == len(cols)).items())[-6:])
        out["csv_historico"] = info
    for w in (50, 51):
        out[f"pdf_se{w}"], _ = get(f"https://www.dge.gob.pe/portal/docs/vigilancia/sala/2026/SE{w}/dengue.pdf")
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
for f in (rain, senamhi, dengue, air):
    try: result[f.__name__] = f()
    except Exception: result[f.__name__] = {"fallo": traceback.format_exc()[-900:]}
json.dump(result, open(sys.argv[1], "w"), ensure_ascii=False, indent=1, default=str)
