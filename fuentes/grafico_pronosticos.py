"""Pronósticos NMME de Niño 1+2 frente a lo que pasó. Uso: informe.json index.json salida.png"""
import collections, json, sys
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

d, idx = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
o = collections.defaultdict(list)
for y in idx["days"]: o[int(y["date"][5:7]) - 1].append(y["nino12"])
obs = [float(np.mean(o[k])) for k in range(12)]
past = {k: d["pasados"][f"2026{k + 1:02d}"]["NMME"]["valores"][:9] for k in range(12)}
err = {l: [past[k][l] - obs[k + l] for k in range(12) if k + l < 12] for l in range(9)}
for l in (0, 1, 3, 6): e = err[l]; print(f"adelanto {l} meses: n={len(e)} sesgo={np.mean(e):+.2f} error_medio={np.mean(np.abs(e)):.2f} por_debajo={sum(x < 0 for x in e)}/{len(e)}")
print("diciembre según cada mes:", {k + 1: past[k][11 - k] for k in range(3, 12)}, "ocurrido", round(obs[11], 2))
mem = np.vstack([np.array(x["valores"]) for x in d["diciembre"].values()]); lo, mid, hi = np.percentile(mem, [10, 50, 90], axis=0)
print("escenarios", mem.shape, "rango10-90", np.round(lo, 1).tolist(), np.round(hi, 1).tolist(), "promedio de modelos", past[11])
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 13})
f, a = plt.subplots(figsize=(12, 7), facecolor="#dde5e4"); a.set_facecolor("#dde5e4")
for k in range(3, 11): a.plot(range(k, k + 9), past[k], color="#8a9da0", lw=1.8, label="Pronósticos de abril a noviembre" if k == 3 else None)
a.fill_between(range(11, 20), lo, hi, color="#b80f62", alpha=.16, lw=0); a.plot(range(11, 20), past[11], color="#b80f62", lw=3, label="Pronóstico de diciembre (banda: 8 de cada 10 escenarios)")
a.plot(range(12), obs, color="#12282d", lw=5, solid_capstyle="round", label="Lo que pasó")
a.set_xticks(range(20), ["ene\n2026", *"feb mar abr may jun jul ago set oct nov dic".split(), "ene\n2027", *"feb mar abr may jun jul ago".split()])
a.set_ylabel("°C sobre lo normal"); a.axhline(0, color="#3d5257", lw=1); a.grid(axis="y", color="#b9c7c7", lw=.8); a.set_axisbelow(True)
for s in a.spines.values(): s.set_visible(False)
a.tick_params(length=0); a.set_xlim(-.3, 19.3)
a.set_title("Los modelos se quedaron cortos con el mar del norte del Perú", loc="left", fontsize=19, fontweight="bold", color="#12282d", pad=44)
a.legend(loc="lower left", bbox_to_anchor=(-.01, 1.0), ncol=3, frameon=False, fontsize=11.5, columnspacing=1.4)
f.text(.045, .015, "Franja Niño 1+2. Pronósticos: promedio NMME de la NOAA. Lo que pasó: Mar Caliente con NOAA OISST; diciembre hasta el día 28. Comparación preliminar.", fontsize=10, color="#3d5257")
f.tight_layout(rect=(0, .035, 1, 1)); f.savefig(sys.argv[3], dpi=130)
