from datetime import date, timedelta

import numpy as np
import pytest

from marcaliente.climatology import Base, Accumulator, doy


def fill(acc, start, end, f):
    d = start
    while d <= end:
        acc.add(d, np.full(acc.shape, f(d), "f4"))
        d += timedelta(days=1)


def test_doy_is_stable_across_leap_years():
    assert doy(date(2024, 2, 29)) == 59
    assert doy(date(2023, 3, 1)) == doy(date(2024, 3, 1)) == 60
    assert doy(date(2023, 12, 31)) == doy(date(2024, 12, 31)) == 365


def test_constant_sea_gives_constant_base():
    acc = Accumulator((2, 3))
    fill(acc, date(1991, 1, 1), date(1992, 12, 31), lambda d: 20)
    assert (acc.finish() == 2000).all()


def test_feb_29_exists_without_leap_years():
    acc = Accumulator((1, 1))
    fill(acc, date(1991, 1, 1), date(1991, 12, 31), lambda d: 20)
    assert acc.finish()[59, 0, 0] == 2000


def test_window_wraps_around_new_year():
    acc = Accumulator((1, 1))
    fill(acc, date(1991, 1, 1), date(1991, 12, 31),
         lambda d: 11 if d in {date(1991, 12, 27), date(1991, 1, 6)} else 0)
    b = acc.finish()
    assert b[0, 0, 0] == 200          # (11 + 11) / 11 días
    acc = Accumulator((1, 1))
    fill(acc, date(1991, 1, 1), date(1991, 12, 31),
         lambda d: 11 if d in {date(1991, 12, 26), date(1991, 1, 7)} else 0)
    assert acc.finish()[0, 0, 0] == 0


def test_land_stays_missing_and_anomaly_is_nan(tmp_path):
    acc = Accumulator((240, 680))
    f = np.full((240, 680), 20, "f4")
    f[0, 0] = np.nan
    for i in range(365):
        acc.add(date(1991, 1, 1) + timedelta(days=i), f)
    Base(acc.finish(), acc.max_jump()).save(tmp_path / "b.npz")
    base = Base.load(tmp_path / "b.npz")
    a = base.anomaly(np.full((240, 680), 23.5, "f4"), date(2026, 5, 1))
    assert np.isnan(a[0, 0]) and a[5, 5] == pytest.approx(3.5)


def test_max_jump_only_uses_consecutive_days():
    acc = Accumulator((240, 680))
    for d, v in ((1, 20), (2, 20.5), (9, 25)):
        acc.add(date(1991, 1, d), np.full((240, 680), v, "f4"))
    raw = acc.max_jump(remove_season=False)
    assert raw == pytest.approx(0.5)
