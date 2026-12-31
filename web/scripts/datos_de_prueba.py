"""Datos INVENTADOS para diseñar la web sin conexión. Se marcan con demo:true y nunca se publican."""
import json, sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parents[2] / "pipeline"))
from marcaliente.grid import LATS, LONS
from marcaliente.source import Remote
from marcaliente.store import Store

root = Path(__file__).parents[1] / "public/datos"
rng = np.random.default_rng(7)
lat, lon = LATS[:, None], LONS[None, :]
ola = lambda: sum(rng.normal() * np.sin(lat * rng.uniform(.05, .5) + lon * rng.uniform(.03, .3) + rng.uniform(0, 6)) for _ in range(9)) / 3
ruido = [ola() for _ in range(4)]
s, inicio = Store(root), date(2026, 1, 1)
for i in range(355):
    d = inicio + timedelta(days=i)
    if date(2026, 8, 10) <= d <= date(2026, 8, 14):
        continue  # un hueco, para ver cómo se muestra
    k = 1 / (1 + np.exp(-(i - 170) / 45))
    lengua = np.exp(-((lat + 2) / (4 + 5 * np.clip((lon - 230) / 60, 0, 1))) ** 2) * np.clip((lon - 185) / 95, 0, 1) ** 1.3
    a = 7.2 * k * lengua - .6 * (1 - k) + .45 * sum(r * np.sin(i / 23 + j) for j, r in enumerate(ruido))
    s.put(Remote(d, "final" if i < 341 else "preliminary", "prueba", ""), "prueba", "", a.astype("f4"), a.size)
s.write(datetime.now(timezone.utc))
f = root / "index.json"
x = json.loads(f.read_text()); x["demo"] = True; f.write_text(json.dumps(x))

# Eventos pasados, también inventados.
def curva(ini, fin, alto, centro, ancho, semilla):
    r, dias = np.random.default_rng(semilla), (fin - ini).days + 1
    t = np.arange(dias)
    ruido = np.convolve(r.normal(0, 1, dias + 20), np.ones(21) / 21, "valid") * 1.6
    return [round(float(v), 2) for v in alto * np.exp(-((t - centro) / ancho) ** 2) - .3 + ruido]
E = {"1982": (date(1982, 1, 1), date(1983, 8, 31), 4.2, 455, 170, 1), "1997": (date(1997, 1, 1), date(1998, 8, 31), 4.0, 350, 190, 2), "2016": (date(2016, 12, 1), date(2017, 8, 31), 2.4, 95, 45, 3)}
from marcaliente.grid import COAST
(root / "events.json").write_text(json.dumps({k: {
    "start": str(a), "end": str(b), "series": curva(a, b, *p), "frames": [],
    "coast": {n: curva(a, b, p[0] * (1.3 - i * .12), *p[1:3], p[3] * 10 + i) for i, n in enumerate(COAST)},
} for k, (a, b, *p) in E.items()}))
(root / "normals.json").write_text(json.dumps({n: [round(23 - i + 2 * float(np.cos((d - 60) / 58)), 2) for d in range(366)] for i, n in enumerate(["norte", *COAST])}))

# Lluvia inventada: una mancha que entra del mar a la costa.
from marcaliente import rain
y, x = np.mgrid[0:rain.HEIGHT, 0:rain.WIDTH]
mm = np.stack([30 * np.exp(-((x - 10 - 1.4 * h) ** 2 + (y - 60 - .3 * h) ** 2) / 160) for h in range(rain.HOURS)])
rain.write(root, np.datetime64("2026-12-18T05") + np.arange(rain.HOURS), mm, datetime.now(timezone.utc))

# Pronóstico inventado, con el índice oficial igual al de los días de prueba.
from marcaliente import forecast
dias = json.loads((root / "index.json").read_text())["days"]
meses, _ = forecast.monthly(dias)
antes = {forecast.add("2026-01", m): [round(m * .4 + k * .2 - .05 * k * k, 2) for k in range(9)] for m in range(12)}
esc = {f"m{i}": np.array(antes["2026-12"]) + rng.normal(0, .5, (20, 9)) for i in range(3)}
(root / "forecast.json").write_text(json.dumps(forecast.build(antes, esc, meses, dias, datetime.now(timezone.utc))))

# La serie de cada punto de costa, leída de las capas de prueba.
import subprocess
subprocess.run([sys.executable, str(Path(__file__).with_name("costa.py"))], check=True)
