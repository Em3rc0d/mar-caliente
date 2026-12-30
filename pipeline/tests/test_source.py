from datetime import date

import numpy as np
import pytest

from marcaliente import source
from marcaliente.source import BadFile, Remote, open_sst, parse_listing

D1 = date(2026, 12, 1)
XML = """<?xml version="1.0"?><ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
<Contents><Key>data/v2.1/avhrr/202612/oisst-avhrr-v02r01.20261201.nc</Key><ETag>"a"</ETag></Contents>
<Contents><Key>data/v2.1/avhrr/202612/oisst-avhrr-v02r01.20261201_preliminary.nc</Key><ETag>"b"</ETag></Contents>
<Contents><Key>data/v2.1/avhrr/202612/readme.txt</Key><ETag>"c"</ETag></Contents></ListBucketResult>"""


def test_parses_both_stages():
    assert [(r.date.isoformat(), r.stage, r.etag) for r in parse_listing(XML)] == [
        ("2026-12-01", "final", "a"), ("2026-12-01", "preliminary", "b")]


@pytest.mark.parametrize("raw", [b"<html>503</html>", b"", b"\x89HDF\r\n\x1a\n cortado"])
def test_bad_bytes_raise_badfile(raw):
    with pytest.raises(BadFile):
        open_sst(raw, D1)


def test_truncated_real_file_raises(nc):
    raw = nc(D1)
    with pytest.raises(BadFile):
        open_sst(raw[: len(raw) // 2], D1)


def test_internal_date_must_match(nc):
    with pytest.raises(BadFile, match="fecha"):
        open_sst(nc(D1), date(2026, 12, 2))


def test_crop_shape_and_orientation(nc):
    a = open_sst(nc(D1), D1)
    assert a.shape == (240, 680) and a.dtype == np.float32
    assert a[0, 0] == pytest.approx(-29.875 * 0.1 + 120.125 * 0.05, abs=0.01)
    assert a[-1, -1] == pytest.approx(29.875 * 0.1 + 289.875 * 0.05, abs=0.01)


def test_land_is_nan(nc):
    fill = np.full((720, 1440), 20.0)
    fill[300, 500] = np.nan
    assert np.isnan(open_sst(nc(D1, fill), D1)).sum() == 1


def test_fallback_order(monkeypatch, nc):
    raw, seen = nc(D1), []

    def get(url):
        seen.append(url)
        if "erddap" in url:
            return raw
        if "ncei" in url:
            return b"<html>mantenimiento</html>"
        raise OSError("caido")

    monkeypatch.setattr(source, "_get", get)
    sst, origin, sha = source.fetch(Remote(D1, "preliminary", "data/v2.1/avhrr/202612/x.nc", "b"))
    assert origin == "erddap" and len(sha) == 64 and sst.shape == (240, 680)
    assert ["s3" in seen[0], "ncei" in seen[1], "NrtAgg" in seen[2]] == [True] * 3


def test_all_origins_down_raises(monkeypatch):
    def get(url):
        raise OSError("caido")
    monkeypatch.setattr(source, "_get", get)
    with pytest.raises(BadFile, match="ningún origen"):
        source.fetch(Remote(D1, "final", "k.nc", ""))
