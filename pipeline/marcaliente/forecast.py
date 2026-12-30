"""Pronóstico mensual de NMME para Niño 1+2 y cuánto acertó antes. Solo cuentas; la descarga va aparte."""
import numpy as np

HOT = 1.5  # °C sobre lo normal: desde aquí el mes cuenta como «mar muy caliente»
LEAD = 3
MIN_SCENARIOS = 30


class BadForecast(ValueError):
    pass


def add(month: str, n: int) -> str:
    t = int(month[:4]) * 12 + int(month[5:7]) - 1 + n
    return f"{t // 12}-{t % 12 + 1:02d}"


def skill(past: dict[str, list[float]], observed: dict[str, float], lead: int = LEAD) -> dict:
    """Error a `lead` meses, separado en meses comunes y meses de mar muy caliente. Solo meses completos."""
    groups = {"calm": [], "hot": []}
    for start, values in sorted(past.items()):
        target = add(start, lead)
        if target in observed and lead < len(values):
            groups["hot" if observed[target] >= HOT else "calm"].append((target, values[lead] - observed[target]))
    out = {"lead": lead, "since": min(past), "hot_from": HOT}
    for name, rows in groups.items():
        e = [x for _, x in rows]
        out[name] = {"n": len(e), "error": round(float(np.mean(np.abs(e))), 2) if e else None,
                     "short": sum(x < 0 for x in e), "years": sorted({t[:4] for t, _ in rows})}
    return out


def build(past, scenarios, observed, partial, days, now) -> dict:
    """past: inicio → promedio de modelos; scenarios: modelo → [escenario][mes]; observed: meses completos."""
    issued = max(past)
    members = np.vstack([np.asarray(v, "f8") for v in scenarios.values()])
    if members.shape[0] < MIN_SCENARIOS or members.shape[1] < 9 or not np.isfinite(members[:, :9]).all():
        raise BadForecast(f"escenarios incompletos: {members.shape}")
    year = f"{issued[:4]}-01"
    values = np.concatenate([v[:9] for v in past.values()])
    if not np.isfinite(values).all() or np.abs(values).max() > 10:
        raise BadForecast("pronóstico fuera de rango")
    if any(len(v) < 9 for m, v in past.items() if m >= year):  # en años viejos hay emisiones más cortas
        raise BadForecast("falta algún mes en los pronósticos de este año")
    low, high = np.percentile(members[:, :9], [10, 90], axis=0)
    return {
        "issued": issued, "generated_at": now.isoformat(timespec="seconds"),
        "source": "NMME, NOAA Climate Prediction Center",
        "observed": {m: round(v, 2) for m, v in sorted({**observed, **partial}.items()) if m >= year},
        "partial": {"month": next(iter(partial)), "until": days} if partial else None,
        "past": {m: [round(float(x), 2) for x in v[:9]] for m, v in sorted(past.items()) if m >= year},
        "band": {"low": np.round(low, 2).tolist(), "high": np.round(high, 2).tolist()},
        "models": len(scenarios), "scenarios": int(members.shape[0]),
        "skill": skill(past, observed),
    }
