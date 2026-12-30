"""Lluvia y pronóstico. Van aparte del mar: si uno falla, se conserva lo anterior y el resto sigue."""
import json
from datetime import datetime, timezone
from pathlib import Path

from . import forecast, nmme, rain, source
from .store import write_json


def update_rain(root: Path, now: datetime, fetch=rain.fetch) -> bool:
    path = root / "rain.json"
    old = json.loads(path.read_text()) if path.exists() else None
    last = old and Path(old["image"]).stem  # rain-AAAAMMDDTHH
    got = fetch(f"{last[5:9]}-{last[9:11]}-{last[11:]}" if last else None)
    if got is None:
        return False
    rain.write(root, *got, now)
    return True


def update_forecast(root: Path, now: datetime, get=source._get) -> bool:
    saved, path = root / "nmme.json", root / "forecast.json"
    state = json.loads(saved.read_text()) if saved.exists() else nmme.seed()
    state, _ = nmme.refresh(state, get)
    days = json.loads((root / "index.json").read_text())["days"]
    official = {m: v for m, v in nmme.parse_official(get(nmme.OFFICIAL).decode()).items() if m >= min(state["past"])}
    new = forecast.build(state["past"], state["scenarios"], official, days, now)
    old = json.loads(path.read_text()) if path.exists() else {}
    same = {**new, "generated_at": None} == {**old, "generated_at": None}
    if not same:
        write_json(path, new)
    if not same or not saved.exists():
        write_json(saved, state)
    return not same


def run(root: Path, now: datetime, fetch_rain=rain.fetch, get=source._get) -> dict:
    out = {}
    for name, job in (("rain", lambda: update_rain(root, now, fetch_rain)), ("forecast", lambda: update_forecast(root, now, get))):
        try:
            out[name] = {"changed": job(), "error": None}
        except Exception as e:  # cualquier fallo de una fuente externa: se informa y se sigue
            out[name] = {"changed": False, "error": f"{type(e).__name__}: {e}"[:300], "bad": isinstance(e, (rain.BadRain, forecast.BadForecast))}
    path = root / "rain.json"
    if path.exists():
        r = json.loads(path.read_text())
        start = datetime.fromisoformat(r["start"].replace("Z", "+00:00"))
        out["rain"]["age_hours"] = round((now - start).total_seconds() / 3600 - r["hours"], 1)
    path = root / "forecast.json"
    if path.exists():
        out["forecast"]["issued"] = json.loads(path.read_text())["issued"]
    month = f"{now:%Y-%m}"
    out["rain"]["alert"] = out["rain"].get("age_hours", 999) > 48 or out["rain"].get("bad", False)
    # La NOAA publica hacia el día 8; recién el 15 se considera atrasado.
    out["forecast"]["alert"] = (now.day >= 15 and out["forecast"].get("issued", "") < month) or out["forecast"].get("bad", False)
    return out


if __name__ == "__main__":
    import sys

    print(json.dumps(run(Path(sys.argv[1]), datetime.now(timezone.utc)), ensure_ascii=False, indent=2))
