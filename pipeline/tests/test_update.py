import hashlib
from datetime import date, datetime, timedelta, timezone

import numpy as np
import pytest

from marcaliente.climatology import Base
from marcaliente.source import BadFile, Remote
from marcaliente.store import Store
from marcaliente.update import plan_updates, update

NOW = datetime(2026, 12, 15, 18, tzinfo=timezone.utc)
TODAY = NOW.date()


def D(s):
    return date.fromisoformat(f"2026-{s}")


def rem(a, b, stage="preliminary"):
    n = (D(b) - D(a)).days + 1
    return [Remote(D(a) + timedelta(days=i), stage, "k", "e") for i in range(n)]


def test_five_late_days_are_all_taken():
    have = {r.date: "preliminary" for r in rem("11-20", "12-09")}
    assert len(plan_updates(rem("12-01", "12-14"), have, TODAY)) == 5


def test_final_replaces_preliminary():
    plan = plan_updates(rem("12-07", "12-07", "final"), {D("12-07"): "preliminary"}, D("12-23"))
    assert [r.stage for r in plan] == ["final"]


def test_nothing_new_is_empty():
    assert plan_updates(rem("12-07", "12-07", "final"), {D("12-07"): "final"}, D("12-23")) == []


def test_only_best_stage_per_day_in_order():
    plan = plan_updates(rem("12-02", "12-02") + rem("12-01", "12-02", "final"), {}, TODAY)
    assert [(r.date, r.stage) for r in plan] == [(D("12-01"), "final"), (D("12-02"), "final")]


def test_window_grows_after_outage():
    plan = plan_updates(rem("10-01", "12-14"), {D("11-01"): "final"}, TODAY)
    assert plan[0].date == D("10-02") and plan[-1].date == D("12-14")


@pytest.fixture
def base():
    return Base(np.full((366, 240, 680), 2000, "i2"), 0.5)


def field(v):
    return np.full((240, 680), v, "f4")


def digest(root):
    return {p.relative_to(root): hashlib.sha256(p.read_bytes()).hexdigest() for p in root.rglob("*") if p.is_file()}


def test_rejected_day_keeps_last_good(tmp_path, base):
    remote = rem("12-10", "12-12")

    def fetch(r):
        if r.date == D("12-12"):
            raise BadFile("cortado")
        return field(22 if r.date == D("12-10") else 60), "s3", "a" * 64

    rep = update(tmp_path, base, remote, NOW, fetch=fetch)
    assert rep.added == ["2026-12-10"] and set(rep.rejected) == {"2026-12-11", "2026-12-12"}
    s = Store(tmp_path)
    assert max(s.days) == D("12-10") and rep.latest_age_days == 5


def test_big_jump_can_be_accepted_by_hand(tmp_path, base):
    remote = rem("12-10", "12-11")
    fetch = lambda r: (field(22 if r.date == D("12-10") else 24), "s3", "a" * 64)
    assert "2026-12-11" in update(tmp_path, base, remote, NOW, fetch=fetch).rejected
    assert update(tmp_path, base, remote, NOW, fetch=fetch, accept={D("12-11")}).added == ["2026-12-11"]


def test_second_run_changes_no_bytes(tmp_path, base):
    remote, fetch = rem("12-10", "12-12"), lambda r: (field(22), "s3", "a" * 64)
    update(tmp_path, base, remote, NOW, fetch=fetch)
    before = digest(tmp_path)
    rep = update(tmp_path, base, remote, NOW + timedelta(hours=6), fetch=fetch)
    assert not rep.changed and digest(tmp_path) == before
