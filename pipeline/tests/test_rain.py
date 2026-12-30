import json
from datetime import datetime, timezone

import numpy as np
import pytest
from PIL import Image

from marcaliente import rain

T0 = np.datetime64("2026-12-27T02:00")
times = lambda n: T0 + np.arange(n) * np.timedelta64(30, "m")


def test_dos_medias_horas_suman_una_hora():
    hours, mm = rain.hourly(times(4), np.array([1, 3, 0, 2]).reshape(4, 1, 1) / 1800)
    assert mm.ravel() == pytest.approx([4, 2])
    assert str(hours[1]) == "2026-12-27T03"


def test_media_hora_sin_dato_deja_la_hora_vacia():
    _, mm = rain.hourly(times(2), np.array([np.nan, 1.0]).reshape(2, 1, 1) / 1800)
    assert np.isnan(mm).all() and rain.encode(mm).max() == 0


@pytest.mark.parametrize("t", [times(4)[[0, 1, 3]], times(5)[1:], times(6)[[0, 1, 4, 5]]])
def test_rechaza_horas_con_huecos_o_desfasadas(t):
    with pytest.raises(rain.BadRain):
        rain.hourly(t, np.zeros((len(t), 1, 1)))


@pytest.mark.parametrize("v", [-5, 500])
def test_rechaza_lluvia_imposible(v):
    with pytest.raises(rain.BadRain):
        rain.hourly(times(2), np.full((2, 1, 1), v / 1800))


def test_codigo_distingue_no_llueve_de_sin_dato():
    assert list(rain.encode(np.array([np.nan, 0, 25, 100, 180]))) == [0, 1, 128, 255, 255]


def test_guarda_una_hora_en_su_sitio_y_borra_la_anterior(tmp_path):
    (tmp_path / "rain-viejo.png").write_bytes(b"x")
    mm = np.zeros((rain.HOURS, rain.HEIGHT, rain.WIDTH))
    mm[10, 5, 7] = 100
    hours = np.datetime64("2026-12-27T02") + np.arange(rain.HOURS)
    meta = rain.write(tmp_path, hours, mm, datetime(2026, 12, 30, tzinfo=timezone.utc))
    px = np.asarray(Image.open(tmp_path / meta["image"]))
    assert px[rain.HEIGHT + 5, rain.WIDTH + 7] == 255 and (px == 255).sum() == 1
    assert json.loads((tmp_path / "rain.json").read_text())["start"] == "2026-12-27T02:00Z"
    assert not (tmp_path / "rain-viejo.png").exists()


def test_no_guarda_si_falta_demasiado(tmp_path):
    with pytest.raises(rain.BadRain):
        rain.write(tmp_path, None, np.full((rain.HOURS, rain.HEIGHT, rain.WIDTH), np.nan), datetime.now(timezone.utc))
    assert not list(tmp_path.iterdir())
