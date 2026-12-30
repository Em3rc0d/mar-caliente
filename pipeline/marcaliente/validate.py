import numpy as np

SST_MIN, SST_MAX = -3.0, 45.0
MAX_CELL_CHANGE = 0.01
# El evento 2026-27 rebasa registros: se tolera 50 % más que el mayor salto de 1991-2020.
JUMP_TOLERANCE = 1.5


def ocean_cells(field: np.ndarray) -> int:
    return int(np.isfinite(field).sum())


def validate(sst, prev_cells: int | None, jump: float | None, max_jump: float) -> list[str]:
    """Problemas encontrados; lista vacía = aceptado."""
    cells = ocean_cells(sst)
    if cells == 0:
        return ["campo vacío: no hay celdas de mar"]
    problems = []
    low, high = float(np.nanmin(sst)), float(np.nanmax(sst))
    if low < SST_MIN or high > SST_MAX:
        problems.append(f"fuera de rango: {low:.1f} a {high:.1f} °C")
    if prev_cells and abs(cells - prev_cells) / prev_cells > MAX_CELL_CHANGE:
        problems.append(f"celdas de mar: {cells}, antes {prev_cells}")
    if jump is not None and abs(jump) > JUMP_TOLERANCE * max_jump:
        problems.append(f"salto de Niño 1+2: {jump:+.2f} °C en un día")
    return problems
