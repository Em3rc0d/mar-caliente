from datetime import date

import netCDF4
import numpy as np
import pytest


def make_nc(tmp_path, day: date, fill=None) -> bytes:
    """NetCDF con la misma forma que OISST: sst(time, zlev, lat, lon)."""
    path = tmp_path / f"{day}.nc"
    with netCDF4.Dataset(path, "w") as ds:
        for name, size in (("time", 1), ("zlev", 1), ("lat", 720), ("lon", 1440)):
            ds.createDimension(name, size)
        t = ds.createVariable("time", "f4", ("time",))
        t.units = "days since 1978-01-01 12:00:00"
        t[:] = (day - date(1978, 1, 1)).days
        lat = ds.createVariable("lat", "f4", ("lat",))
        lat[:] = np.arange(720) * 0.25 - 89.875
        lon = ds.createVariable("lon", "f4", ("lon",))
        lon[:] = np.arange(1440) * 0.25 + 0.125
        sst = ds.createVariable("sst", "i2", ("time", "zlev", "lat", "lon"), fill_value=-999)
        sst.scale_factor = 0.01
        data = fill if fill is not None else np.add.outer(lat[:] * 0.1, lon[:] * 0.05)
        sst[0, 0] = np.ma.masked_invalid(data)
    return path.read_bytes()


@pytest.fixture
def nc(tmp_path):
    return lambda day, fill=None: make_nc(tmp_path, day, fill)


@pytest.fixture
def field():
    f = np.full((240, 680), 20.0, "f4")
    f[:, 660:] = np.nan
    return f
