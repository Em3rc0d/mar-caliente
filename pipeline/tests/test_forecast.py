from datetime import datetime, timezone

import numpy as np
import pytest

from marcaliente.forecast import BadForecast, add, build, skill

NOW = datetime(2026, 12, 30, tzinfo=timezone.utc)


def test_suma_meses_cruzando_el_ano():
    assert add("2026-11", 3) == "2027-02" and add("2026-01", 0) == "2026-01"


def test_separa_meses_comunes_y_calientes():
    past = {"2020-01": [0, 0, 0, 1.0], "2023-01": [0, 0, 0, 1.0], "2023-02": [0, 0, 0, 3.0]}
    s = skill(past, {"2020-04": 0.5, "2023-04": 2.0, "2023-05": 2.5})
    assert s["calm"] == {"n": 1, "error": 0.5, "short": 0, "years": ["2020"]}
    assert s["hot"] == {"n": 2, "error": 0.75, "short": 1, "years": ["2023"]}


def test_un_mes_a_medias_se_muestra_pero_no_cuenta_para_el_acierto():
    past = {"2026-09": [1] * 9, "2026-12": [2] * 9}
    f = build(past, {"a": np.ones((40, 9))}, {"2025-12": 0.1, "2026-11": 5.0}, {"2026-12": 5.9}, "2026-12-28", NOW)
    assert f["observed"] == {"2026-11": 5.0, "2026-12": 5.9}
    assert f["skill"]["hot"]["n"] == 0 and f["partial"] == {"month": "2026-12", "until": "2026-12-28"}


def test_la_banda_guarda_ocho_de_cada_diez():
    m = np.tile(np.arange(101)[:, None] / 10, (1, 9))
    f = build({"2026-12": [5] * 9}, {"a": m}, {}, {}, None, NOW)
    assert f["band"]["low"][0] == 1.0 and f["band"]["high"][0] == 9.0 and f["scenarios"] == 101


@pytest.mark.parametrize("past,m", [([5] * 8, np.ones((40, 9))), ([5] * 9, np.ones((5, 9))), ([99] * 9, np.ones((40, 9))), ([5] * 9, np.full((40, 9), np.nan))])
def test_rechaza_pronosticos_rotos(past, m):
    with pytest.raises(BadForecast):
        build({"2026-12": past}, {"a": m}, {}, {}, None, NOW)
