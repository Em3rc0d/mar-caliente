"""Arma forecast.json con el informe ya descargado. Uso: informe.json index.json salida.json"""
import collections, json, sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "pipeline"))
from marcaliente.forecast import build

d, idx = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
past = {f"{k[:4]}-{k[4:]}": v for k, v in d["historial"].items()}
official = {f"{p[0]}-{int(p[1]):02d}": float(p[3]) for l in d["oficial"].splitlines()[1:] if len(p := l.split()) == 10}
ours = collections.defaultdict(list)
for x in idx["days"]: ours[x["date"][:7]].append(x["nino12"])
ours = {m: sum(v) / len(v) for m, v in ours.items()}
last = idx["days"][-1]["date"]
full = {m: v for m, v in official.items() if m >= min(past)}
print("mayor diferencia con el índice oficial:", round(max(abs(ours[m] - full[m]) for m in ours if m in full), 2))
partial = {m: v for m, v in ours.items() if m not in full}
out = build(past, d["escenarios"], full, partial, last, datetime.fromisoformat(d["hora"]))
json.dump(out, open(sys.argv[3], "w"), ensure_ascii=False)
print(json.dumps(out["skill"], ensure_ascii=False)); print(out["band"], out["past"]["2026-12"], out["scenarios"], out["partial"])
