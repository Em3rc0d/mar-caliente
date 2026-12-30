"""Región de datos: 30°S-30°N, 120°E-290°E, celdas de 0,25°. Fila 0 = sur."""
import numpy as np

LATS = -29.875 + 0.25 * np.arange(240)
LONS = 120.125 + 0.25 * np.arange(680)
SHAPE = (240, 680)
COAST_RADIUS_KM = 50

# lat, lon (0-360)
COAST = {
    "tumbes": (-3.50, 279.40),
    "paita": (-5.09, 278.80),
    "chimbote": (-9.08, 281.35),
    "callao": (-12.06, 282.80),
    "pisco": (-13.71, 283.70),
    "ilo": (-17.64, 288.60),
}


def _near(lat: float, lon: float) -> np.ndarray:
    la, lo = np.radians(LATS)[:, None], np.radians(LONS)[None, :]
    p, q = np.radians(lat), np.radians(lon)
    h = np.sin((la - p) / 2) ** 2 + np.cos(la) * np.cos(p) * np.sin((lo - q) / 2) ** 2
    return 2 * 6371 * np.arcsin(np.sqrt(h)) <= COAST_RADIUS_KM


_COAST_MASKS = {name: _near(*pos) for name, pos in COAST.items()}
_N12 = (slice(80, 120), slice(600, 640))  # 0-10°S, 270-280°E


def nino12(field: np.ndarray) -> float:
    box = field[_N12]
    weight = np.cos(np.radians(LATS[_N12[0]]))[:, None] * np.isfinite(box)
    return float(np.nansum(box * weight) / weight.sum())


def coast_cells(field: np.ndarray) -> dict[str, int]:
    return {n: int(np.isfinite(field[m]).sum()) for n, m in _COAST_MASKS.items()}


def coast_values(field: np.ndarray) -> dict[str, float | None]:
    out = {}
    for name, mask in _COAST_MASKS.items():
        cells = field[mask]
        cells = cells[np.isfinite(cells)]
        out[name] = float(cells.mean()) if cells.size else None
    return out
