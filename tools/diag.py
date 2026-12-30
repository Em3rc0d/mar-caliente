"""Revisión única: qué tan reciente es cada fuente pública. Una consulta por página, sin credenciales."""
import re
import requests

S = requests.Session()
S.headers["User-Agent"] = "mar-caliente/0.1 (+https://github.com/Em3rc0d/mar-caliente)"

def get(url, **k):
    try:
        r = S.get(url, timeout=60, **k)
        return r.status_code, r
    except requests.RequestException as e:
        return type(e).__name__, None

def text(html):
    return re.sub(r"\s+", " ", re.sub(r"<(script|style).*?</\1>|<[^>]+>", " ", html, flags=re.S))

def robots(host, *paths):
    from urllib.robotparser import RobotFileParser
    s, r = get(f"https://{host}/robots.txt")
    if s != 200: return print("ROBOTS", host, s)
    p = RobotFileParser(); p.parse(r.text.splitlines())
    print("ROBOTS", host, {x: p.can_fetch("mar-caliente", f"https://{host}{x}") for x in paths})

BUCKET = "https://noaa-cdr-sea-surface-temp-optimum-interpolation-pds.s3.amazonaws.com/"
s, r = get(BUCKET + "?list-type=2&prefix=data/v2.1/avhrr/202612/&start-after=data/v2.1/avhrr/202612/oisst-avhrr-v02r01.20261219")
print("S3", s, re.findall(r"<Key>[^<]*\.(\d{8}\w*)\.nc</Key><LastModified>(.*?)<", r.text) if r else "")
N = "/data/sea-surface-temperature-optimum-interpolation/v2.1/access/avhrr/202612/"
robots("www.ncei.noaa.gov", N)
for d in range(21, 30):
    s, r = get(f"https://www.ncei.noaa.gov{N}oisst-avhrr-v02r01.202612{d}_preliminary.nc", stream=True)
    print("NCEI", d, s, r.headers.get("Last-Modified") if r else "")
for ds in ("ncdcOisst21NrtAgg", "ncdcOisst21Agg"):
    s, r = get(f"https://coastwatch.pfeg.noaa.gov/erddap/griddap/{ds}.csv?time%5B(last)%5D")
    print("ERDDAP", ds, s, r.text.split()[-1] if s == 200 else "")
for ds in ("noaacrwsstDaily", "noaacrwsstanomalyDaily"):
    s, r = get(f"https://coastwatch.noaa.gov/erddap/griddap/{ds}.csv?time%5B(last)%5D")
    print("CRW", ds, s, r.text.split()[-1] if s == 200 else "")
s, r = get("https://www.cpc.ncep.noaa.gov/data/indices/wksst9120.for")
print("CPC", s, r.text[:260] + "\n...\n" + r.text[-260:] if s == 200 else "")
robots("www.naylamp.dhn.mil.pe", "/tsm_tabla.php")
s, r = get("https://www.naylamp.dhn.mil.pe/tsm_tabla.php")
print("DHN", s, len(r.text) if r else "", text(r.text)[:1800] if s == 200 else "")
if s == 200:
    i = r.text.find("Paita"); print("DHN html:", r.text[max(0, i - 700):i + 500])
robots("www.senamhi.gob.pe", "/?p=estaciones", "/mapas/mapa-estaciones-2/")
s, r = get("https://www.senamhi.gob.pe/?p=estaciones")
print("SENAMHI", s, text(r.text)[:900] if s == 200 else "")
robots("enfen.imarpe.gob.pe", "/comunicados/")
s, r = get("https://enfen.imarpe.gob.pe/comunicados/")
print("ENFEN", s, re.findall(r"N\s*[°º]\s*\d{1,2}\s*-\s*20\d\d", r.text)[:5] if s == 200 else "")
