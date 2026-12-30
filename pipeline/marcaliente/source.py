"""OISST v2.1 de la NOAA: listar, descargar y abrir, con ERDDAP como respaldo."""
import hashlib
import re
import threading
import time
from dataclasses import dataclass
from datetime import date
from typing import Literal
from xml.etree import ElementTree

import netCDF4
import numpy as np
import requests

from .grid import LATS, LONS, SHAPE

S3 = "https://noaa-cdr-sea-surface-temp-optimum-interpolation-pds.s3.amazonaws.com/"
ERDDAP = "https://coastwatch.pfeg.noaa.gov/erddap/griddap/"
DATASETS = {"preliminary": "ncdcOisst21NrtAgg", "final": "ncdcOisst21Agg"}
HEADERS = {"User-Agent": "mar-caliente/0.1 (+https://github.com/Em3rc0d/mar-caliente)"}
RETRY_WAITS = (2, 8, 30)
_HDF5 = threading.Lock()  # la biblioteca HDF5 no admite hilos a la vez
_NAME = re.compile(r"oisst-avhrr-v02r01\.(\d{4})(\d\d)(\d\d)(_preliminary)?\.nc$")

Stage = Literal["preliminary", "final"]


class BadFile(Exception):
    """El archivo no llegó, está dañado o no es el día pedido."""


@dataclass(frozen=True)
class Remote:
    date: date
    stage: Stage
    key: str
    etag: str


def key_for(day: date, stage: Stage = "final") -> str:
    suffix = "_preliminary" if stage == "preliminary" else ""
    return f"data/v2.1/avhrr/{day:%Y%m}/oisst-avhrr-v02r01.{day:%Y%m%d}{suffix}.nc"


def _get(url: str) -> bytes:
    for wait in (*RETRY_WAITS, None):
        try:
            r = requests.get(url, headers=HEADERS, timeout=(15, 120))
            if r.status_code == 404:
                raise FileNotFoundError(url)
            r.raise_for_status()
            return r.content
        except FileNotFoundError:
            raise
        except requests.RequestException:
            if wait is None:
                raise
            time.sleep(wait)
    raise AssertionError


def parse_listing(xml: str) -> list[Remote]:
    ns = "{http://s3.amazonaws.com/doc/2006-03-01/}"
    out = []
    for item in ElementTree.fromstring(xml).iter(f"{ns}Contents"):
        key = item.findtext(f"{ns}Key", "")
        m = _NAME.search(key)
        if m:
            stage = "preliminary" if m[4] else "final"
            etag = item.findtext(f"{ns}ETag", "").strip('"')
            out.append(Remote(date(int(m[1]), int(m[2]), int(m[3])), stage, key, etag))
    return out


def list_remote(year: int, month: int) -> list[Remote]:
    url = f"{S3}?list-type=2&prefix=data/v2.1/avhrr/{year}{month:02d}/"
    return parse_listing(_get(url).decode())


def missing_from_copy(have: list[Remote], start: date) -> list[Remote]:
    """Días que ERDDAP ya tiene y la copia pública todavía no."""
    known, extra = {(r.date, r.stage) for r in have}, []
    for stage, dataset in DATASETS.items():
        url = f"{ERDDAP}{dataset}.csv?time%5B({start}T12:00:00Z):(last)%5D"
        try:
            days = [date.fromisoformat(line[:10]) for line in _get(url).decode().splitlines()[2:]]
        except (OSError, ValueError):
            continue  # la copia pública basta; se reintenta en la próxima corrida
        extra += [Remote(d, stage, key_for(d, stage), "") for d in days if (d, stage) not in known]
    return extra


def open_sst(raw: bytes, expected: date) -> np.ndarray:
    """SST recortada a la región; tierra = NaN."""
    if not raw.startswith((b"\x89HDF", b"CDF")):
        raise BadFile("el contenido no es NetCDF")
    try:
        with _HDF5, netCDF4.Dataset("mem.nc", memory=raw) as ds:
            when = ds["time"]
            got = netCDF4.num2date(when[0], when.units, only_use_cftime_datetimes=True)
            if (got.year, got.month, got.day) != (expected.year, expected.month, expected.day):
                raise BadFile(f"la fecha interna es {got:%Y-%m-%d}, se esperaba {expected}")
            lat = np.asarray(ds["lat" if "lat" in ds.variables else "latitude"][:])
            lon = np.asarray(ds["lon" if "lon" in ds.variables else "longitude"][:])
            i, j = int(np.argmin(abs(lat - LATS[0]))), int(np.argmin(abs(lon - LONS[0])))
            rows, cols = slice(i, i + SHAPE[0]), slice(j, j + SHAPE[1])
            if not (np.allclose(lat[rows], LATS, atol=0.01) and np.allclose(lon[cols], LONS, atol=0.01)):
                raise BadFile("la grilla no es la esperada")
            sst = ds["sst"][0, 0, rows, cols]
            return np.ma.filled(sst.astype("f4"), np.nan)
    except BadFile:
        raise
    except Exception as e:  # netCDF4 lanza tipos distintos según dónde se corte el archivo
        raise BadFile(f"no se pudo leer: {e}") from e


def _urls(r: Remote):
    yield "s3", S3 + r.key
    dataset = DATASETS[r.stage]
    yield "erddap", (
        f"{ERDDAP}{dataset}.nc?sst%5B({r.date}T12:00:00Z)%5D%5B(0.0)%5D"
        f"%5B({LATS[0]}):({LATS[-1]})%5D%5B({LONS[0]}):({LONS[-1]})%5D")


def fetch(r: Remote) -> tuple[np.ndarray, str, str]:
    """(SST, origen, sha256). Un origen con archivo dañado también pasa al siguiente."""
    errors = []
    for origin, url in _urls(r):
        try:
            raw = _get(url)
            return open_sst(raw, r.date), origin, hashlib.sha256(raw).hexdigest()
        except (BadFile, OSError) as e:
            errors.append(f"{origin}: {e}")
    raise BadFile(f"ningún origen entregó {r.date} ({r.stage}): " + "; ".join(errors))
