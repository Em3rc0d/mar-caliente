"""Lo «normal»: promedio 1991-2020 por día del año, con ventana de 11 días."""
from datetime import date, timedelta

import numpy as np

from .grid import SHAPE, nino12

HALF_WINDOW = 5
MISSING = -32768


def doy(d: date) -> int:
    """0-365; el 29 de febrero siempre es 59 y el 1 de marzo siempre es 60."""
    return (date(2000, d.month, d.day) - date(2000, 1, 1)).days


class Accumulator:
    def __init__(self, shape=SHAPE):
        self.shape = tuple(shape)
        self.sum = np.zeros((366, *self.shape), "f4")
        self.count = np.zeros((366, *self.shape), "u1")
        self.nino12: dict[date, float] = {}

    def add(self, d: date, sst: np.ndarray) -> None:
        ok, i = np.isfinite(sst), doy(d)
        self.sum[i] += np.where(ok, sst, 0)
        self.count[i] += ok
        if self.shape == SHAPE:
            self.nino12[d] = nino12(sst)

    def finish(self) -> np.ndarray:
        """int16 en centésimas de °C; MISSING donde nunca hubo mar."""
        out = np.full((366, *self.shape), MISSING, "i2")
        for i in range(366):
            window = [(i + k) % 366 for k in range(-HALF_WINDOW, HALF_WINDOW + 1)]
            n = self.count[window].sum(0, dtype="i4")
            total = self.sum[window].sum(0, dtype="f8")
            ok = n > 0
            out[i][ok] = np.rint(total[ok] / n[ok] * 100).astype("i2")
        return out

    def max_jump(self, remove_season: bool = True) -> float:
        season = np.zeros(366)
        if remove_season:
            base = Base(self.finish(), 0)
            season = np.array([nino12(base.normal(i)) for i in range(366)])
        a = {d: v - season[doy(d)] for d, v in self.nino12.items()}
        day = timedelta(days=1)
        return max((abs(v - a[d - day]) for d, v in a.items() if d - day in a), default=0.0)


class Base:
    def __init__(self, table: np.ndarray, max_jump: float):
        self.table, self.max_jump = table, float(max_jump)

    def normal(self, i: int) -> np.ndarray:
        t = self.table[i]
        return np.where(t == MISSING, np.nan, t / 100).astype("f4")

    def anomaly(self, sst: np.ndarray, d: date) -> np.ndarray:
        return sst - self.normal(doy(d))

    def save(self, path) -> None:
        np.savez_compressed(path, table=self.table, max_jump=self.max_jump)

    @classmethod
    def load(cls, path) -> "Base":
        with np.load(path) as z:
            return cls(z["table"], float(z["max_jump"]))
