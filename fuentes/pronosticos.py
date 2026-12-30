"""¿Se pueden bajar gratis pronósticos mensuales del mar frente al Perú? Una visita por dirección."""
import json, re, sys, tempfile
from datetime import datetime, timezone

sys.argv.append("/dev/null")
import requests
from urllib import robotparser

UA = "MarCaliente/0.1 (+https://github.com/Em3rc0d/mar-caliente)"
S = requests.Session(); S.headers["User-Agent"] = UA
rob = {}


def get(u, limit=40_000_000):
    host = "/".join(u.split("/")[:3])
    if host not in rob:
        rp = robotparser.RobotFileParser()
        r = S.get(host + "/robots.txt", timeout=30)
        rp.parse(r.text.splitlines() if r.ok and "<html" not in r.text[:300].lower() else (["User-agent: *", "Disallow: /"] if r.status_code >= 500 else []))
        rob[host] = rp
    if not rob[host].can_fetch(UA, u):
        return {"url": u, "robots": "no permite"}, b""
    r = S.get(u, timeout=60)
    return {"url": u, "estado": r.status_code, "tipo": r.headers.get("content-type"), "modificado": r.headers.get("last-modified"), "bytes": len(r.content)}, r.content[:limit]


out = {"hora": datetime.now(timezone.utc).isoformat(timespec="seconds")}


def links(b): return re.findall(r'href="([^"?/][^"?]*)"', b.decode("utf-8", "replace"))


def nmme():
    root, o = "https://ftp.cpc.ncep.noaa.gov/NMME/realtime_anom/", {}
    i, b = get(root); o["raiz"] = i; models = [x for x in links(b) if x.endswith("/")]; o["modelos"] = models
    import eccodes as ec
    import numpy as np
    for m in [x for x in models if re.match(r"ENSMEAN|NMME|CFSv2|GFDL|NASA|CanSIPS|CanESM|GEM|NCAR|COLA", x)]:
        i, b = get(root + m); dates = sorted(x for x in links(b) if re.match(r"\d{10}/", x)); d = {"ultimas": dates[-3:]}
        o[m] = d
        if not dates: continue
        i, b = get(root + m + dates[-1]); files = links(b); d["archivos"] = [f for f in files if "tmpsfc" in f][:12]
        f = next((f for f in files if f.startswith("tmpsfc") and "ensmean" in f.lower() and "anom" in f), None)
        if not f: continue
        i, b = get(root + m + dates[-1] + f); d["archivo"] = i; d["nino12"] = []; d["nino34"] = []
        with tempfile.NamedTemporaryFile() as t:
            t.write(b); t.flush()
            with open(t.name, "rb") as g:
                while (h := ec.codes_grib_new_from_file(g)) is not None:
                    v = ec.codes_get_values(h); la = ec.codes_get_array(h, "latitudes"); lo = ec.codes_get_array(h, "longitudes") % 360
                    miss = ec.codes_get(h, "missingValue"); ok = (v != miss) & (abs(v) < 50); w = np.cos(np.radians(la))
                    for k, (s, n, a, e) in {"nino12": (-10, 0, 270, 280), "nino34": (-5, 5, 190, 240)}.items():
                        c = ok & (la >= s) & (la <= n) & (lo >= a) & (lo <= e)
                        d[k].append([str(ec.codes_get(h, "dataDate")), ec.codes_get(h, "stepRange"), round(float((v[c] * w[c]).sum() / w[c].sum()), 2)])
                    d["param"] = ec.codes_get(h, "name"); ec.codes_release(h)
    return o


def otros():
    o = {}
    for k, u in {"cpc_fuerza": "https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/roni/strengths/",
                 "cpc_fuerza2": "https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/roni/probabilities.php",
                 "iri": "https://forecast.ccsr.columbia.edu/forecasts/enso/forecast",
                 "coen": "https://www.gob.pe/institucion/indeci/colecciones/noticias"}.items():
        try:
            i, b = get(u); h = b.decode("utf-8", "replace"); i["datos"] = sorted(set(re.findall(r"[\"'(]([^\"'() ]+\.(?:json|csv|txt|nc)[^\"'() ]*)", h)))[:15]
            i["texto"] = re.sub(r"\s+", " ", re.sub(r"<script.*?</script>|<style.*?</style>|<[^>]+>", " ", h, flags=re.S))[:1200]
            o[k] = i
        except Exception as e: o[k] = {"url": u, "error": repr(e)[:200]}
    return o


for f in (nmme, otros):
    try: out[f.__name__] = f()
    except Exception as e: out[f.__name__] = {"fallo": repr(e)[:500]}
json.dump(out, open(sys.argv[1], "w"), ensure_ascii=False, indent=1, default=str)
