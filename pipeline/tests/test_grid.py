import numpy as np
import pytest

from marcaliente.grid import COAST, coast_values, nino12


def test_nino12_uses_only_its_box():
    f = np.zeros((240, 680), "f4")
    f[80:120, 600:640] = 5
    assert nino12(f) == pytest.approx(5)


def test_nino12_ignores_land():
    f = np.full((240, 680), 3.0, "f4")
    f[80:100, 620:640] = np.nan
    assert nino12(f) == pytest.approx(3)


def test_coast_points_are_local():
    f = np.zeros((240, 680), "f4")
    v = coast_values(f)
    assert list(v) == ["tumbes", "paita", "chimbote", "callao", "pisco", "ilo"] == list(COAST)
    # celda más cercana a Paita (-5.09, 278.80)
    f[99, 634] = 9
    v = coast_values(f)
    assert v["paita"] > 0 and v["ilo"] == 0 and v["callao"] == 0


def test_coast_without_ocean_is_none():
    assert coast_values(np.full((240, 680), np.nan, "f4"))["ilo"] is None
