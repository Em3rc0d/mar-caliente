from datetime import date, timedelta

import pytest

from marcaliente.checks import cpc_drift, latest_enfen, parse_cpc

CPC = """ Weekly SST data starts week centered on 2Sep1981

                 Nino1+2      Nino3        Nino34        Nino4
 Week          SST SSTA     SST SSTA     SST SSTA     SST SSTA
 02DEC2026     28.5 5.8     29.6 4.0     29.0 2.4     28.5-0.1
 09DEC2026     28.9 6.4     29.9 4.8     30.2 3.6     28.6 0.0
"""


def test_parses_week_even_without_space_before_minus():
    assert parse_cpc(CPC) == {date(2026, 12, 2): 5.8, date(2026, 12, 9): 6.4}


def test_latest_enfen():
    assert latest_enfen("Comunicado Oficial Enfen N° 22-2026 y N° 21 - 2026 y N°25-2025") == (22, 2026)
    assert latest_enfen("<h1>Mantenimiento</h1>") is None


def series(weeks, last_extra=0.0):
    start = date(2026, 9, 2)
    cpc = {start + timedelta(weeks=i): 5.0 for i in range(weeks)}
    ours = {}
    for i, w in enumerate(cpc):
        for k in range(-3, 4):
            ours[w + timedelta(days=k)] = 5.4 + (last_extra if i == weeks - 1 else 0)
    return ours, cpc


def test_constant_offset_is_not_drift():
    assert cpc_drift(*series(10)) == pytest.approx(0)


def test_sudden_change_is_drift():
    assert cpc_drift(*series(10, 1.0)) == pytest.approx(1.0)


def test_needs_six_weeks():
    assert cpc_drift(*series(5)) is None
