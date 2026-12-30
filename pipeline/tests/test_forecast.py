from datetime import datetime, timezone

import numpy as np
import pytest

from marcaliente.forecast import BadForecast, add, build, monthly, skill

NOW = datetime(2027, 1, 9, tzinfo=timezone.utc)
OK = {"a": np.ones((40, 9))}


def days(month, n, value):
    return [{"date": f"{month}-{i + 1:02d}", "nino12": value} for i in range(n)]


def test_suma_meses_cruzando_el_ano():
    assert add("2026-11", 3) == "2027-02" and add("2027-01", -11) == "2026-02"


def test_separa_meses_comunes_y_calientes():
    past = {"2020-01": [0, 0, 0, 1.0], "2023-01": [0, 0, 0, 1.0], "2023-02": [0, 0, 0, 3.0]}
    s = skill(past, {"2020-04": 0.5, "2023-04": 2.0, "2023-05": 2.5})
    assert s["calm"] == {"n": 1, "error": 0.5, "short": 0, "years": ["2020"]}
    assert s["hot"] == {"n": 2, "error": 0.75, "short": 1, "years": ["2023"]}


def test_en_enero_se_ven_los_doce_meses_anteriores():
    past = {add("2025-10", i): [1.0] * 9 for i in range(16)}  # hasta 2027-01
    f = build(past, OK, {"2026-10": 5.0, "2026-11": 5.0}, days("2026-11", 30, 5.1) + days("2026-12", 31, 5.9) + days("2027-01", 7, 5.0), NOW)
    assert f["issued"] == "2027-01" and list(f["past"])[0] == "2026-02" and len(f["past"]) == 12
    assert f["observed"] == {"2026-10": 5.0, "2026-11": 5.0, "2026-12": 5.9, "2027-01": 5.0}
    assert f["partial"] == {"month": "2027-01", "until": "2027-01-07"}
    assert f["skill"]["hot"]["n"] == 2  # diciembre espera al dato oficial


def test_el_mes_en_curso_necesita_cinco_dias():
    full, running = monthly(days("2026-12", 31, 5.9) + days("2027-01", 4, 1.0))
    assert full == {"2026-12": pytest.approx(5.9)} and running is None


def test_avisa_si_el_oficial_se_aleja_del_nuestro():
    with pytest.raises(BadForecast, match="oficial"):
        build({"2026-12": [5] * 9}, OK, {"2026-11": 3.0}, days("2026-11", 30, 5.0) + days("2026-12", 9, 5.0), NOW)


def test_la_banda_guarda_ocho_de_cada_diez():
    m = np.tile(np.arange(101)[:, None] / 10, (1, 9))
    f = build({"2026-12": [5] * 9}, {"a": m}, {"2026-11": 5.0}, days("2026-11", 30, 5.0) + days("2026-12", 9, 5.0), NOW)
    assert f["band"]["low"][0] == 1.0 and f["band"]["high"][0] == 9.0 and f["scenarios"] == 101


@pytest.mark.parametrize("past,m", [([5] * 8, np.ones((40, 9))), ([5] * 9, np.ones((5, 9))), ([99] * 9, np.ones((40, 9))), ([5] * 9, np.full((40, 9), np.nan))])
def test_rechaza_pronosticos_rotos(past, m):
    with pytest.raises(BadForecast):
        build({"2026-12": past}, {"a": m}, {"2026-11": 5.0}, days("2026-11", 30, 5.0) + days("2026-12", 9, 5.0), NOW)
