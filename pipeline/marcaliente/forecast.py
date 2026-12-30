"""Pronóstico mensual de NMME para Niño 1+2 y cuánto acertó antes. Solo cuentas; la descarga va aparte."""
import numpy as np

HOT = 1.5  # °C sobre lo normal: desde aquí el mes cuenta como «mar muy caliente»
LEAD = 3
MIN_SCENARIOS = 30
MAX_GAP = 0.5  # °C entre nuestro mes y el oficial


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


def monthly(days: list[dict]) -> tuple[dict[str, float], dict | None]:
    """De los días de Mar Caliente a meses terminados y, aparte, el mes en curso (con 5 días o más)."""
    groups: dict[str, list[float]] = {}
    for d in days:
        groups.setdefault(d["date"][:7], []).append(d["nino12"])
    if not groups:
        return {}, None
    now, until = max(groups), days[-1]["date"]
    full = {m: float(np.mean(v)) for m, v in groups.items() if m != now and len(v) >= 25}
    running = {"month": now, "until": until, "value": float(np.mean(groups[now]))} if len(groups[now]) >= 5 else None
    return full, running


def build(past, scenarios, official, days, now) -> dict:
    """past: inicio → promedio de modelos; scenarios: modelo → [escenario][mes]; official: índice mensual de la NOAA."""
    issued = max(past)
    members = np.vstack([np.asarray(v, "f8")[:, :9] for v in scenarios.values()])
    if members.shape[0] < MIN_SCENARIOS or members.shape[1] < 9 or not np.isfinite(members).all():
        raise BadForecast(f"escenarios incompletos: {members.shape}")
    first = add(issued, -11)  # siempre 12 emisiones, también al cambiar de año
    values = np.concatenate([v[:9] for v in past.values()])
    if not np.isfinite(values).all() or np.abs(values).max() > 10:
        raise BadForecast("pronóstico fuera de rango")
    recent = {m: v for m, v in sorted(past.items()) if m >= first}
    if any(len(v) < 9 for v in recent.values()):  # en años viejos hay emisiones más cortas
        raise BadForecast("falta algún mes en los pronósticos recientes")
    ours, running = monthly(days)
    both = [m for m in ours if m in official]
    if not both or max(abs(ours[m] - official[m]) for m in both) > MAX_GAP:
        raise BadForecast("el índice oficial no coincide con el de Mar Caliente")
    # El oficial tarda unos días en salir: mientras tanto se muestra el nuestro, pero no cuenta para el acierto.
    observed = {**ours, **official}
    if running and running["month"] not in official:
        observed[running["month"]] = running["value"]
    else:
        running = None
    low, high = np.percentile(members, [10, 90], axis=0)
    return {
        "issued": issued, "generated_at": now.isoformat(timespec="seconds"),
        "source": "NMME, NOAA Climate Prediction Center",
        "observed": {m: round(v, 2) for m, v in sorted(observed.items()) if m >= first},
        "partial": running and {k: running[k] for k in ("month", "until")},
        "past": {m: [round(float(x), 2) for x in v[:9]] for m, v in recent.items()},
        "band": {"low": np.round(low, 2).tolist(), "high": np.round(high, 2).tolist()},
        "models": len(scenarios), "scenarios": int(members.shape[0]),
        "skill": skill(past, official),
    }
