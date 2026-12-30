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
        raise OSError("caido")

    monkeypatch.setattr(source, "_get", get)
    sst, origin, sha = source.fetch(Remote(D1, "preliminary", "data/v2.1/avhrr/202612/x.nc", "b"))
    assert origin == "erddap" and len(sha) == 64 and sst.shape == (240, 680)
    assert len(seen) == 2 and "s3" in seen[0] and "NrtAgg" in seen[1]


def test_all_origins_down_raises(monkeypatch):
    def get(url):
        raise OSError("caido")
    monkeypatch.setattr(source, "_get", get)
    with pytest.raises(BadFile, match="ningún origen"):
        source.fetch(Remote(D1, "final", "k.nc", ""))


def test_erddap_fills_days_the_public_copy_lacks(monkeypatch):
    # el final del 12 no existe: no debe pedirse, o ERDDAP entregaría el día vecino
    times = {"ncdcOisst21NrtAgg": range(8, 29), "ncdcOisst21Agg": [8, 9, 10, 11, 13]}

    def get(url):
        assert "2026-12-08" in url and "last" in url
        days = next(v for k, v in times.items() if f"/{k}.csv" in url)
        return ("time\nUTC\n" + "".join(f"2026-12-{d:02d}T12:00:00Z\n" for d in days)).encode()

    monkeypatch.setattr(source, "_get", get)
    have = [Remote(date(2026, 12, d), "preliminary", "k", "") for d in range(8, 22)]
    extra = source.missing_from_copy(have, date(2026, 12, 8))
    got = {(r.date.day, r.stage) for r in extra}
    assert {(d, "preliminary") for d in range(22, 29)} <= got
    assert {(d, "final") for d in (8, 9, 10, 11, 13)} <= got and len(got) == 12


def test_erddap_down_is_not_fatal(monkeypatch):
    def get(url):
        raise OSError("caido")
    monkeypatch.setattr(source, "_get", get)
    assert source.missing_from_copy([], date(2026, 12, 8)) == []


def test_reads_erddap_layout(tmp_path):
    """ERDDAP nombra latitude/longitude, cuenta segundos y entrega solo la región."""
    import netCDF4
    from marcaliente.grid import LATS, LONS
    p = tmp_path / "e.nc"
    with netCDF4.Dataset(p, "w", format="NETCDF3_CLASSIC") as ds:
        for n, v in (("time", [1796126400.0]), ("zlev", [0.0]), ("latitude", LATS), ("longitude", LONS)):
            ds.createDimension(n, len(v))
            ds.createVariable(n, "f8", (n,))[:] = v
        ds["time"].units = "seconds since 1970-01-01T00:00:00Z"
        ds.createVariable("sst", "f4", ("time", "zlev", "latitude", "longitude"), fill_value=-9.99)[:] = 21
    assert open_sst(p.read_bytes(), D1).mean() == pytest.approx(21)
