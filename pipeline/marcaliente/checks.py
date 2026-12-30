"""Contrastes que no cambian los datos: solo avisan."""
import re
from datetime import date, datetime, timedelta
from statistics import median

CPC_URL = "https://www.cpc.ncep.noaa.gov/data/indices/wksst9120.for"
ENFEN_URL = "https://enfen.imarpe.gob.pe/comunicados/"
DRIFT_LIMIT = 0.7
MIN_WEEKS, HISTORY = 6, 12

_ROW = re.compile(r"^\s*(\d\d[A-Z]{3}\d{4})\s+(-?\d+\.\d)\s*(-?\d+\.\d)", re.M)
_ENFEN = re.compile(r"N\s*[°º]\s*(\d{1,2})\s*-\s*(20\d\d)")


def parse_cpc(text: str) -> dict[date, float]:
    """Semana (miércoles central) -> anomalía de Niño 1+2."""
    return {datetime.strptime(d.title(), "%d%b%Y").date(): float(a) for d, _, a in _ROW.findall(text)}


def cpc_drift(ours: dict[date, float], cpc: dict[date, float]) -> float | None:
    """Cambio de la última diferencia semanal frente a la mediana de las 12 anteriores."""
    diffs = []
    for week in sorted(cpc):
        days = [ours.get(week + timedelta(days=k)) for k in range(-3, 4)]
        if None not in days:
            diffs.append(sum(days) / 7 - cpc[week])
    if len(diffs) < MIN_WEEKS:
        return None
    return diffs[-1] - median(diffs[-HISTORY - 1:-1])


def latest_enfen(html: str) -> tuple[int, int] | None:
    found = [(int(y), int(n)) for n, y in _ENFEN.findall(html)]
    if not found:
        return None
    y, n = max(found)
    return n, y
