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
    assert (tmp_path / ev["frames"][0]["layer"]).exists()
