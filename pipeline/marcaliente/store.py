"""Lo que lee la web: capas PNG e index.json."""
import hashlib
import io
import json
import os
from datetime import date, datetime, timedelta
from pathlib import Path

import numpy as np
from PIL import Image

from .grid import coast_values, nino12
from .source import Remote

LIMIT = 14.0  # °C; la costa norte ya supera +11


def encode(anom: np.ndarray) -> bytes:
    """Gris de 8 bits, norte arriba. 0 = sin dato, 1-255 = -LIMIT a +LIMIT °C."""
    ok = np.isfinite(anom)
    px = np.zeros(anom.shape, "u1")
    scaled = (np.clip(anom[ok], -LIMIT, LIMIT) + LIMIT) / (2 * LIMIT) * 254 + 1
    px[ok] = np.rint(scaled).astype("u1")
    buf = io.BytesIO()
    Image.fromarray(px[::-1]).save(buf, "PNG", optimize=True)
    return buf.getvalue()


def decode(png: bytes) -> np.ndarray:
    px = np.asarray(Image.open(io.BytesIO(png)))[::-1].astype("f4")
    return np.where(px == 0, np.nan, (px - 1) / 254 * 2 * LIMIT - LIMIT)


def summary(anom: np.ndarray) -> dict:
    coast = {k: None if v is None else round(v, 2) for k, v in coast_values(anom).items()}
    return {"nino12": round(nino12(anom), 2), "coast": coast}


def write_json(path: Path, data) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    os.replace(tmp, path)


class Store:
    def __init__(self, root):
        self.root = Path(root)
        self.layers = self.root / "layers"
        self.layers.mkdir(parents=True, exist_ok=True)
        self.days: dict[date, dict] = {}
        index = self.root / "index.json"
        if index.exists():
            for entry in json.loads(index.read_text())["days"]:
                self.days[date.fromisoformat(entry["date"])] = entry

    def put(self, r: Remote, origin: str, sha256: str, anom: np.ndarray, cells: int) -> None:
        old = self.days.get(r.date)
        if old and old["stage"] == "final" and r.stage == "preliminary":
            return
        png = encode(anom)
        name = f"layers/{r.date}.{hashlib.sha256(png).hexdigest()[:8]}.png"
        (self.root / name).write_bytes(png)
        if old and old["layer"] != name:
            (self.root / old["layer"]).unlink(missing_ok=True)
        self.days[r.date] = {
            "date": str(r.date), "stage": r.stage, "layer": name, **summary(anom),
            "cells": cells, "source_key": r.key, "origin": origin, "sha256": sha256,
        }

    def missing(self) -> list[str]:
        if not self.days:
            return []
        first, last = min(self.days), max(self.days)
        span = (first + timedelta(days=i) for i in range((last - first).days))
        return [str(d) for d in span if d not in self.days]

    def write(self, now: datetime) -> None:
        days = [self.days[d] for d in sorted(self.days)]
        latest = {k: days[-1][k] for k in ("date", "stage")} if days else None
        write_json(self.root / "index.json", {
            "schema": 1, "generated_at": now.isoformat(timespec="seconds"),
            "latest": latest, "missing": self.missing(), "days": days,
        })
