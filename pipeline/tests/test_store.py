import io
import json
from datetime import date, datetime, timezone

import numpy as np
import pytest
from PIL import Image

from marcaliente.source import Remote
from marcaliente.store import Store, decode, encode

NOW = datetime(2026, 12, 23, tzinfo=timezone.utc)


def anom(v):
    a = np.full((240, 680), v, "f4")
    a[0, 0] = np.nan
    return a


def put(s, day, stage, v=2.0):
    s.put(Remote(day, stage, f"k-{stage}", "e"), "s3", "f" * 64, anom(v), cells=100)


def test_roundtrip_is_close():
    a = np.linspace(-10, 10, 240 * 680, dtype="f4").reshape(240, 680)
    a[3, 3] = np.nan
    b = decode(encode(a))
    assert np.nanmax(abs(a - b)) <= 0.0401 and np.isnan(b[3, 3])


def test_saturates_and_puts_north_on_top():
    a = np.zeros((240, 680), "f4")
    a[-1, 0] = 14
    px = np.asarray(Image.open(io.BytesIO(encode(a))))
    assert px[0, 0] == 255 and px.shape == (240, 680)


def test_final_replaces_preliminary(tmp_path):
    s, d = Store(tmp_path), date(2026, 12, 7)
    put(s, d, "preliminary", 2)
    put(s, d, "final", 3)
    s.write(NOW)
    idx = json.loads((tmp_path / "index.json").read_text())
    assert [(x["date"], x["stage"], x["nino12"]) for x in idx["days"]] == [("2026-12-07", "final", 3.0)]
    files = list((tmp_path / "layers").iterdir())
    assert len(files) == 1 and idx["days"][0]["layer"] == f"layers/{files[0].name}"


def test_preliminary_never_replaces_final(tmp_path):
    s, d = Store(tmp_path), date(2026, 12, 7)
    put(s, d, "final", 3)
    put(s, d, "preliminary", 2)
    assert s.days[d]["stage"] == "final" and s.days[d]["nino12"] == 3.0


def test_gap_is_listed_not_filled(tmp_path):
    s = Store(tmp_path)
    put(s, date(2026, 12, 9), "preliminary")
    put(s, date(2026, 12, 12), "preliminary")
    s.write(NOW)
    idx = json.loads((tmp_path / "index.json").read_text())
    assert idx["missing"] == ["2026-12-10", "2026-12-11"] and len(idx["days"]) == 2


def test_reload_keeps_days(tmp_path):
    s = Store(tmp_path)
    put(s, date(2026, 12, 9), "final")
    s.write(NOW)
    assert Store(tmp_path).days == s.days
