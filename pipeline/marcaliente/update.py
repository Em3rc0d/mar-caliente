from dataclasses import dataclass, field
from datetime import date, datetime, timedelta

from . import source
from .climatology import Base
from .grid import nino12
from .source import BadFile, Remote
from .store import Store
from .validate import ocean_cells, validate

FIRST_DAY = date(2026, 1, 1)
LOOKBACK = timedelta(days=30)


@dataclass
class Report:
    added: list[str] = field(default_factory=list)
    replaced: list[str] = field(default_factory=list)
    rejected: dict[str, str] = field(default_factory=dict)
    latest_age_days: int | None = None

    @property
    def changed(self) -> bool:
        return bool(self.added or self.replaced)


def window_start(published) -> date:
    return max(FIRST_DAY, max(published) - LOOKBACK) if published else FIRST_DAY


def plan_updates(remote: list[Remote], published: dict[date, str], today: date) -> list[Remote]:
    start, best = window_start(published), {}
    for r in remote:
        if start <= r.date <= today and (r.date not in best or r.stage == "final"):
            best[r.date] = r
    return [best[d] for d in sorted(best)
            if d not in published or (best[d].stage == "final" and published[d] != "final")]


def update(root, base: Base, remote, now: datetime, fetch=source.fetch, accept=frozenset()) -> Report:
    store, report = Store(root), Report()
    published = {d: e["stage"] for d, e in store.days.items()}
    for r in plan_updates(remote, published, now.date()):
        try:
            sst, origin, sha = fetch(r)
        except BadFile as e:
            report.rejected[str(r.date)] = str(e)
            continue
        anom, cells = base.anomaly(sst, r.date), ocean_cells(sst)
        prev = store.days.get(r.date - timedelta(days=1))
        jump = nino12(anom) - prev["nino12"] if prev and cells else None
        problems = validate(sst, prev and prev["cells"], jump, base.max_jump)
        if problems and r.date not in accept:
            report.rejected[str(r.date)] = "; ".join(problems)
            continue
        store.put(r, origin, sha, anom, cells)
        (report.replaced if r.date in published else report.added).append(str(r.date))
    if report.changed:
        store.write(now)
    if store.days:
        report.latest_age_days = (now.date() - max(store.days)).days
    return report
