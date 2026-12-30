import json
import tempfile
from datetime import datetime, timezone

import netCDF4
import numpy as np
import pytest

from marcaliente import extras, nmme, rain
from marcaliente.forecast import BadForecast

NOW = datetime(2027, 1, 9, 12, tzinfo=timezone.utc)


def nc(value, members=0, months=9):
    with tempfile.NamedTemporaryFile(suffix=".nc") as f:
        with netCDF4.Dataset(f.name, "w") as d:
            dims = (["ensmem"] if members else []) + ["target", "lat", "lon"]
            for n, s in {"ensmem": members or 1, "target": months, "lat": 181, "lon": 360}.items():
                d.createDimension(n, s)
            d.createVariable("lat", "f4", "lat")[:] = np.arange(-90, 91)
            d.createVariable("lon", "f4", "lon")[:] = np.arange(360)
            v = d.createVariable("fcst", "f4", dims)
            v[:] = value
            v[..., 90:, :] = 50  # al norte del ecuador: si se cuela, se nota
            v[..., 90, 270:281] = value
        return open(f.name, "rb").read()


OFFICIAL = "\n".join(["YR MON NINO1+2 ANOM NINO3 ANOM NINO4 ANOM NINO3.4 ANOM"] +
                     [f"{y} {m} 25.0 {5.0 if (y, m) >= (2026, 6) else 0.0} 1 1 1 1 1 1" for y in range(1990, 2027) for m in range(1, 13)])
MODELS = ["A", "B", "C", "D"]


def web(models=MODELS, members=10):
    base, d = nmme.ROOT, "2027010800"
    page = lambda names: "".join(f'<a href="{n}">x</a>' for n in names).encode()
    pages = {base + "ENSMEAN/": page(["?C=N", "/NMME/", "2026120800/", d + "/"]), nmme.OFFICIAL: OFFICIAL.encode(),
             f"{base}ENSMEAN/{d}/": page([f"{m}.tmpsfc.202701.ENSMEAN.anom.nc" for m in ["NMME", *models]] + ["NMME.prate.202701.ENSMEAN.anom.nc"]),
             f"{base}ENSMEAN/{d}/NMME.tmpsfc.202701.ENSMEAN.anom.nc": nc(4)}
    pages |= {f"{base}{m}/{d}/{m}.tmpsfc.202701.anom.nc": nc(3, members) for m in models}
    asked = []

    def get(u):
        asked.append(u)
        if u not in pages:
            raise OSError(f"404 {u}")
        return pages[u]
    return get, asked


@pytest.fixture
def root(tmp_path):
    d = [{"date": str(np.datetime64("2026-06-01") + np.timedelta64(i, "D")), "nino12": 5.05} for i in range(220)]
    (tmp_path / "index.json").write_text(json.dumps({"days": d}))
    return tmp_path


def frames(newer=None):
    hours = np.datetime64("2027-01-05T20") + np.arange(rain.HOURS)
    return None if newer and str(hours[-1]) <= newer else (hours, np.zeros((rain.HOURS, rain.HEIGHT, rain.WIDTH)))


def test_primera_corrida_baja_la_emision_nueva_y_la_segunda_no_repite(root):
    get, asked = web()
    r = extras.run(root, NOW, frames, get)
    assert r["rain"] == {"changed": True, "error": None, "age_hours": 16.0, "alert": False}
    assert r["forecast"] == {"changed": True, "error": None, "issued": "2027-01", "alert": False}
    f = json.loads((root / "forecast.json").read_text())
    assert f["past"]["2027-01"] == [4.0] * 9 and f["scenarios"] == 40 and f["band"]["low"] == [3.0] * 9
    before = {p.name: p.read_bytes() for p in root.iterdir()}
    asked.clear()
    r = extras.run(root, NOW.replace(hour=18), frames, get)
    assert not r["rain"]["changed"] and not r["forecast"]["changed"]
    assert asked == [nmme.ROOT + "ENSMEAN/", nmme.OFFICIAL]
    assert before == {p.name: p.read_bytes() for p in root.iterdir()}


def test_si_todo_falla_se_conserva_lo_anterior(root):
    extras.run(root, NOW, frames, web()[0])
    before = {p.name: p.read_bytes() for p in root.iterdir()}

    def down(*_):
        raise OSError("sin conexión")
    r = extras.run(root, NOW, down, down)
    assert "sin conexión" in r["rain"]["error"] and "sin conexión" in r["forecast"]["error"]
    assert before == {p.name: p.read_bytes() for p in root.iterdir()}
    assert not r["rain"]["alert"]  # un tropiezo no abre aviso; llevar más de 48 horas sin lluvia, sí
    assert extras.run(root, datetime(2027, 1, 12, tzinfo=timezone.utc), down, down)["rain"]["alert"]


def test_una_emision_a_medias_espera(root):
    r = extras.run(root, NOW, frames, web(models=MODELS[:3])[0])
    assert r["forecast"]["issued"] == "2026-12" and r["forecast"]["error"] is None and not r["forecast"]["alert"]
    late = extras.run(root, datetime(2027, 1, 15, tzinfo=timezone.utc), frames, web(models=MODELS[:3])[0])
    assert late["forecast"]["alert"]


def test_un_modelo_sin_su_archivo_no_cambia_nada(root):
    get, _ = web()
    broken = lambda u: get(u) if "/D/" not in u else (_ for _ in ()).throw(OSError("404"))
    r = extras.run(root, NOW, frames, broken)
    assert r["forecast"]["error"] and not (root / "forecast.json").exists() and not (root / "nmme.json").exists()


def test_archivo_ilegible_y_tabla_rara():
    with pytest.raises(BadForecast):
        nmme.nino12(b"<html>")
    with pytest.raises(BadForecast):
        nmme.parse_official("<html>mantenimiento</html>")


def test_lluvia_rota_avisa_y_no_borra(root):
    extras.run(root, NOW, frames, web()[0])
    bad = lambda _: (np.datetime64("2027-01-06T20") + np.arange(rain.HOURS), np.full((rain.HOURS, rain.HEIGHT, rain.WIDTH), np.nan))
    r = extras.run(root, NOW, bad, web()[0])
    assert r["rain"]["alert"] and len(list(root.glob("rain-*.png"))) == 1
