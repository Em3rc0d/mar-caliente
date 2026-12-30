import json
from datetime import date, datetime, timedelta, timezone

import numpy as np

from marcaliente import cli, source
from marcaliente.climatology import Base

NOW = datetime(2026, 1, 12, tzinfo=timezone.utc)


def test_pipeline_end_to_end(monkeypatch, nc, tmp_path):
    """Listado y descarga falsos; todo lo demás es el código real."""
    days = [date(2026, 1, d) for d in range(1, 11) if d != 6]
    xml = '<R xmlns="http://s3.amazonaws.com/doc/2006-03-01/">' + "".join(
        f"<Contents><Key>{source.key_for(d, 'preliminary')}</Key><ETag>x</ETag></Contents>" for d in days) + "</R>"
    sea = np.full((720, 1440), 23.0)

    def get(url):
        if "erddap" in url:
            raise OSError("caido")
        if "list-type" in url:
            return xml.encode()
        return nc(datetime.strptime(url.split("v02r01.")[1][:8], "%Y%m%d").date(), sea)

    monkeypatch.setattr(source, "_get", get)
    base = Base(np.full((366, 240, 680), 2000, "i2"), 0.5)
    out = cli.run_update(tmp_path, base, NOW, frozenset())
    assert out["changed"] and len(out["added"]) == 9 and out["latest_age_days"] == 2
    idx = json.loads((tmp_path / "index.json").read_text())
    assert (tmp_path / "normals.json").exists()
    assert idx["missing"] == ["2026-01-06"] and idx["days"][0]["coast"]["paita"] == 3.0
    assert not cli.run_update(tmp_path, base, NOW + timedelta(hours=6), frozenset())["changed"]


def test_events_have_daily_series_and_five_day_layers(monkeypatch, tmp_path):
    monkeypatch.setattr(cli, "EVENTS", {"1982": (date(1982, 1, 1), date(1982, 1, 11))})

    def fetch(r):
        if r.date.day == 6:
            raise source.BadFile("no está")
        return np.full((240, 680), 24, "f4"), "s3", "a" * 64

    monkeypatch.setattr(source, "fetch", fetch)
    assert cli.events(Base(np.full((366, 240, 680), 2000, "i2"), 0.5), tmp_path) == {"1982": 2}
    ev = json.loads((tmp_path / "events.json").read_text())["1982"]
    assert [f["date"] for f in ev["frames"]] == ["1982-01-01", "1982-01-11"]
    assert ev["series"] == [4.0] * 5 + [None] + [4.0] * 5
    assert ev["coast"]["paita"] == [4.0] * 5 + [None] + [4.0] * 5
    assert (tmp_path / ev["frames"][0]["layer"]).exists()
    src = json.loads((tmp_path / "events" / "fuentes.json").read_text())
    assert len(src) == 10 and "1982-01-06" not in src
    assert src["1982-01-01"] == ["oisst-avhrr-v02r01.19820101.nc", "s3", "a" * 64]


APPROVED = {"number": 22, "year": 2026}


def check_with(monkeypatch, tmp_path, get):
    approved = tmp_path / "enfen.json"
    approved.write_text(json.dumps(APPROVED))
    monkeypatch.setattr(source, "_get", get)
    return cli.run_check(tmp_path, approved)


def test_one_source_down_does_not_hide_the_other(monkeypatch, tmp_path):
    def get(url):
        if "enfen" in url:
            raise OSError("403")
        return b" 23DEC2026     28.4 5.2     30.1 4.9     30.2 3.6     29.7 1.4\n"
    out = check_with(monkeypatch, tmp_path, get)
    assert out["errors"] == {"enfen": "403"}
    assert out["cpc_alert"] is False and out["enfen_new"] is False


def test_new_and_known_communique(monkeypatch, tmp_path):
    page = lambda n: lambda url: (f"Comunicado N° {n}-2026" if "enfen" in url else "").encode()
    assert check_with(monkeypatch, tmp_path, page(23))["enfen_new"] is True
    out = check_with(monkeypatch, tmp_path, page(22))
    assert out["enfen_new"] is False and "enfen" not in out["errors"]


def test_unreadable_pages_are_errors(monkeypatch, tmp_path):
    out = check_with(monkeypatch, tmp_path, lambda url: b"<h1>Mantenimiento</h1>")
    assert set(out["errors"]) == {"enfen", "cpc"}


def test_requests_identify_the_project(monkeypatch):
    seen = {}

    class R:
        status_code, content = 200, b"ok"
        def raise_for_status(self): pass

    monkeypatch.setattr(source.requests, "get", lambda url, **k: seen.update(k) or R())
    source._get("https://ejemplo")
    assert "mar-caliente" in seen["headers"]["User-Agent"]


def test_normals_let_the_web_show_real_temperature(tmp_path):
    table = np.full((366, 240, 680), 2000, "i2")
    table[59] = 2150
    out = cli.write_normals(Base(table, 0.5), tmp_path)
    data = json.loads((tmp_path / "normals.json").read_text())
    assert set(data) == {"norte", "tumbes", "paita", "chimbote", "callao", "pisco", "ilo"} == set(out)
    assert len(data["paita"]) == 366 and data["paita"][58:61] == [20.0, 21.5, 20.0]
