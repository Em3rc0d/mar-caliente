import numpy as np

from marcaliente.validate import ocean_cells, validate


def test_accepts_good_field(field):
    assert validate(field, ocean_cells(field), 0.1, 1.0) == []


def test_first_day_has_nothing_to_compare(field):
    assert validate(field, None, None, 1.0) == []


def test_rejects_out_of_range(field):
    assert "rango" in validate(field + 40, ocean_cells(field), 0.1, 1.0)[0]


def test_rejects_big_jump_with_tolerance(field):
    n = ocean_cells(field)
    assert validate(field, n, 1.4, 1.0) == []
    assert "salto" in validate(field, n, -1.6, 1.0)[0]


def test_rejects_missing_ocean(field):
    less = field.copy()
    less[:10] = np.nan
    assert "celdas" in validate(less, ocean_cells(field), 0.1, 1.0)[0]


def test_rejects_empty(field):
    assert "vacío" in validate(np.full_like(field, np.nan), None, None, 1.0)[0]
