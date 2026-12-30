"""Lluvia por hora sobre el Perú: NASA IMERG tardía, copia pública de dynamical.org.

Un solo PNG con todas las horas (0 = sin dato) y un JSON que dice cómo leerlo.
"""
import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image

SOURCE = "nasa-imerg-analysis-late"
WEST, NORTH, STEP, WIDTH, HEIGHT = -84.0, 2.0, 0.1, 160, 220
HOURS, COLUMNS, TOP = 72, 9, 100.0  # la escala termina en 100 mm por hora
MAX_RATE = 400.0  # más que esto en una hora no es creíble
LATS = NORTH - STEP / 2 - STEP * np.arange(HEIGHT)
LONS = WEST + STEP / 2 + STEP * np.arange(WIDTH)


class BadRain(ValueError):
    pass


def encode(mm):
    """Raíz cuadrada: más detalle en la lluvia débil. 0 = sin dato, 1 = no llueve."""
    b = 1 + np.rint(np.sqrt(np.clip(mm, 0, TOP) / TOP) * 254)
    return np.where(np.isfinite(mm), b, 0).astype("u1")


def hourly(times, rate):
    """De medias horas (kg/m²/s) a horas completas y seguidas (mm). Devuelve inicios de hora y mm."""
    times = np.asarray(times, "datetime64[m]")
    if len(times) % 2 or (np.diff(times) != np.timedelta64(30, "m")).any() or times[0] != times[0].astype("datetime64[h]"):
        raise BadRain("las medias horas no son seguidas o no empiezan en una hora exacta")
    half = np.asarray(rate, "f8") * 1800
    if np.nanmin(half) < -1e-6 or np.nanmax(half) * 2 > MAX_RATE:
        raise BadRain(f"lluvia fuera de rango: {np.nanmin(half):.2f} a {np.nanmax(half) * 2:.0f} mm/h")
    return times[::2].astype("datetime64[h]"), half[::2] + half[1::2]


def write(root: Path, hours, mm, now: datetime):
    if mm.shape != (HOURS, HEIGHT, WIDTH):
        raise BadRain(f"forma inesperada: {mm.shape}")
    empty = np.isnan(mm).mean()
    if empty > 0.05:
        raise BadRain(f"falta el {empty:.0%} de los datos")
    rows = -(-HOURS // COLUMNS)
    sheet = np.zeros((rows * HEIGHT, COLUMNS * WIDTH), "u1")
    for i, frame in enumerate(encode(mm)):
        y, x = i // COLUMNS * HEIGHT, i % COLUMNS * WIDTH
        sheet[y:y + HEIGHT, x:x + WIDTH] = frame
    root.mkdir(parents=True, exist_ok=True)
    name = f"rain-{str(hours[-1]).replace('-', '')}.png"
    Image.fromarray(sheet).save(root / name, optimize=True)
    meta = {"image": name, "start": f"{hours[0]}:00Z", "hours": HOURS, "columns": COLUMNS, "top": TOP,
            "box": {"west": WEST, "north": NORTH, "step": STEP, "width": WIDTH, "height": HEIGHT},
            "generated_at": now.isoformat(timespec="seconds"),
            "source": "NASA GPM IMERG Late Run v07, procesado por dynamical.org (CC BY 4.0)"}
    (root / "rain.json").write_text(json.dumps(meta, ensure_ascii=False))
    for old in root.glob("rain-*.png"):
        if old.name != name:
            old.unlink()
    return meta


def fetch():
    import dynamical_catalog  # solo hace falta al descargar

    v = dynamical_catalog.open(SOURCE, chunks=None)["precipitation_surface"]
    last = v.time.values[-1].astype("datetime64[m]")
    if last == last.astype("datetime64[h]"):
        last -= np.timedelta64(30, "m")  # la última hora está a medias
    first = last - np.timedelta64(HOURS * 60 - 30, "m")
    box = v.sel(time=slice(first, last)).sel(latitude=LATS, longitude=LONS, method="nearest").load()
    if np.abs(box.latitude.values - LATS).max() > 0.01 or np.abs(box.longitude.values - LONS).max() > 0.01:
        raise BadRain("la malla no es la esperada")
    return hourly(box.time.values, box.transpose("time", "latitude", "longitude").values)


def main(root):
    hours, mm = fetch()
    meta = write(Path(root), hours, mm, datetime.now(timezone.utc))
    day = mm[-24:].sum(0)
    print(json.dumps({**meta, "max_mm_24h": round(float(np.nanmax(day)), 1), "max_mm_hora": round(float(np.nanmax(mm)), 1),
                      "celdas_con_lluvia": round(float((day > 1).mean()), 3)}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    import sys

    main(sys.argv[1])
