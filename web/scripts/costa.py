"""Serie diaria del mar en cada punto de costa de lugares.json, leída de las capas ya publicadas. Deja public/datos/costa.json."""
import json
from pathlib import Path

import numpy as np
from PIL import Image

PUBLIC = Path(__file__).parents[1] / "public"
LATS, LONS = 29.875 - 0.25 * np.arange(240), 120.125 + 0.25 * np.arange(680) - 360


def near(lat, lon, reach=50):
    a, o, p, q = np.radians(LATS)[:, None], np.radians(LONS)[None, :], np.radians(lat), np.radians(lon)
    h = np.sin((a - p) / 2) ** 2 + np.cos(a) * np.cos(p) * np.sin((o - q) / 2) ** 2
    return np.nonzero(2 * 6371 * np.arcsin(np.sqrt(h)) <= reach)


def series(layers, points):
    """Décimas de grado por punto y día; None si no hay mar en esa capa."""
    cells = [near(*p) for p in points]
    out = [[] for _ in points]
    for layer in layers:
        a = np.asarray(Image.open(layer)).astype(float)
        for k, at in enumerate(cells):
            v = a[at]
            v = v[v > 0]
            out[k].append(round(float((v.mean() - 1) / 254 * 28 - 14) * 10) if v.size else None)
    return out


if __name__ == "__main__":
    points = json.loads((PUBLIC / "lugares.json").read_text())["points"]
    days = json.loads((PUBLIC / "datos/index.json").read_text())["days"]
    values = series([PUBLIC / "datos" / d["layer"] for d in days], points)
    target = PUBLIC / "datos/costa.json"
    target.write_text(json.dumps({"from": days[0]["date"], "days": len(days), "values": values}, separators=(",", ":")))
    last = [v[-1] for v in values if v[-1] is not None]
    assert len(last) > 0.95 * len(values), "faltan puntos de costa"
    print(target.stat().st_size, "bytes;", len(values), "puntos; último día de", min(last) / 10, "a", max(last) / 10)
