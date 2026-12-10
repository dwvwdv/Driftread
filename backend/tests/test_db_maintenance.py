"""Maintenance plan gates and API contract (#120 P1/P2) without a database."""
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, Mock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from database import get_client
from routers.admin_maintenance import router
from services import db_maintenance
from services.db_maintenance import (
    FreeSpace, MaintenanceBusy, NotEligible, assess_full, maintenance_plan,
)
from services.storage_history import StorageGrowth, StorageHistory

KEY = {"x-api-key": "test-admin-key"}
MB = 1024 * 1024
NOW = datetime(2026, 12, 10, tzinfo=timezone.utc)


def _free(reclaimable):
    return FreeSpace(approx_free_bytes=reclaimable, dead_tuple_bytes=0,
                     scanned_percent=10, reclaimable_bytes=reclaimable)


def test_full_eligible_only_when_every_gate_passes():
    ok = assess_full(200 * MB, _free(100 * MB), 300 * MB, 500 * MB, None, NOW, True)
    assert ok.eligible and ok.reasons == []
    assert ok.reclaimable_bytes == 100 * MB
    assert ok.required_headroom_bytes == int(100 * MB * 1.2)
    assert ok.available_headroom_bytes == 200 * MB


@pytest.mark.parametrize("args,reason", [
    ((200 * MB, _free(100 * MB), 300 * MB, 500 * MB, None, NOW, False), "full_vacuum_disabled"),
    ((200 * MB, None, 300 * MB, 500 * MB, None, NOW, True), "free_space_unmeasured"),
    # 30 MB of 200 MB is under the 20 % floor even though above 16 MB.
    ((200 * MB, _free(30 * MB), 300 * MB, 500 * MB, None, NOW, True), "reclaim_too_small"),
    # Small table: 10 MB is half the table but under the 16 MB floor.
    ((20 * MB, _free(10 * MB), 100 * MB, 500 * MB, None, NOW, True), "reclaim_too_small"),
    # Rewrite needs (300-100)*1.2 = 240 MB; only 100 MB left under the quota.
    ((300 * MB, _free(100 * MB), 400 * MB, 500 * MB, None, NOW, True), "insufficient_headroom"),
    ((200 * MB, _free(100 * MB), 520 * MB, 500 * MB, None, NOW, True), "insufficient_headroom"),
    ((200 * MB, _free(100 * MB), 300 * MB, 500 * MB, NOW - timedelta(hours=23), NOW, True), "cooldown"),
])
def test_full_gates(args, reason):
    result = assess_full(*args)
    assert not result.eligible and reason in result.reasons


def test_reclaimable_never_exceeds_table_size():
    result = assess_full(50 * MB, _free(80 * MB), 100 * MB, 500 * MB, None, NOW, True)
    assert result.reclaimable_bytes == 50 * MB


def test_full_switch_is_fail_closed(monkeypatch):
    for raw, expected in [(None, False), ("", False), ("maybe", False), ("false", False),
                          ("true", True), ("1", True), ("ON", True)]:
        if raw is None:
            monkeypatch.delenv("DB_VACUUM_FULL_ENABLED", raising=False)
        else:
            monkeypatch.setenv("DB_VACUUM_FULL_ENABLED", raw)
        assert db_maintenance.vacuum_full_enabled() is expected


class _Ledger:
    """Only the builders the service uses; anything else fails loudly."""

    def __init__(self, rows=None, insert_error=None):
        self.rows = rows or []
        self.inserts = []
        self.updates = []
        self.insert_error = insert_error
        self._op = None

    def select(self, *_):
        self._op = "select"
        return self

    def order(self, *_, **__):
        return self

    def limit(self, *_):
        return self

    def insert(self, row):
        self._op = ("insert", row)
        return self

    def update(self, row):
        self._op = ("update", row)
        return self

    def delete(self):
        self._op = ("delete",)
        return self

    def eq(self, *_):
        return self

    def lt(self, *_):
        return self

    def execute(self):
        op, self._op = self._op, None
        if op == "select":
            return Mock(data=self.rows)
        if op[0] == "insert":
            if self.insert_error:
                raise self.insert_error
            self.inserts.append(op[1])
            return Mock(data=[{"id": "00000000-0000-0000-0000-000000000001",
                               "reasons": [], "started_at": NOW.isoformat(),
                               "finished_at": op[1].get("finished_at"), **op[1]}])
        if op[0] == "update":
            self.updates.append(op[1])
        return Mock(data=[])


def _stats():
    return {"observed_at": NOW.isoformat(), "stats_reset": None, "database_bytes": 300 * MB, "tables": [
        {"name": "articles", "total_bytes": 200 * MB, "index_bytes": 20 * MB, "n_live_tup": 30000,
         "n_dead_tup": 4000, "vacuum_trigger_dead": 2000, "autovacuum_tuned": True},
        {"name": "feeds", "total_bytes": 1 * MB, "index_bytes": 0},
        {"name": "article_revisions", "total_bytes": 50 * MB, "index_bytes": 5 * MB},
    ]}


def _db(ledger):
    db = Mock(spec=["rpc", "table"])
    db.rpc.return_value.execute.return_value.data = _stats()
    db.table.return_value = ledger
    return db


def _history(rate):
    growth = None if rate is None else StorageGrowth(
        start_at=NOW - timedelta(days=7), end_at=NOW, elapsed_days=7, article_count_per_day=0,
        table_bytes_per_day=0, index_bytes_per_day=0, total_bytes_per_day=0,
        database_bytes_per_day=rate)
    return StorageHistory(observed_at=NOW, points=[], growth=growth)


@pytest.mark.asyncio
async def test_plan_reads_catalog_only_by_default(monkeypatch):
    monkeypatch.delenv("DATABASE_QUOTA_MB", raising=False)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    measure = Mock()
    with patch.object(db_maintenance, "storage_history", AsyncMock(return_value=_history(10 * MB))), \
         patch.object(db_maintenance, "_measure_free_space", measure):
        plan = await maintenance_plan(_db(_Ledger()))
    measure.assert_not_called()
    assert [t.name for t in plan.tables] == ["articles", "article_revisions"]
    assert plan.level == "ok" and plan.usage_ratio == pytest.approx(0.6)
    assert plan.projected_days_to_quota == pytest.approx(20)
    assert not plan.direct_connection and not plan.full_vacuum_enabled
    assert plan.tables[0].full_vacuum.reasons == ["full_vacuum_disabled", "free_space_unmeasured"]


@pytest.mark.asyncio
@pytest.mark.parametrize("rate", [None, 0.0, -5.0])
async def test_no_projection_without_growth(monkeypatch, rate):
    with patch.object(db_maintenance, "storage_history", AsyncMock(return_value=_history(rate))):
        plan = await maintenance_plan(_db(_Ledger()))
    assert plan.projected_days_to_quota is None


@pytest.mark.asyncio
async def test_measured_plan_reports_reasons_and_cooldown(monkeypatch):
    monkeypatch.setenv("DB_VACUUM_FULL_ENABLED", "true")
    recent = [{"id": "r1", "table_name": "articles", "action": "vacuum_full", "status": "succeeded",
               "reasons": [], "started_at": (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat(),
               "finished_at": (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()}]
    measured = {"articles": _free(120 * MB), "article_revisions": "pgstattuple_missing"}
    with patch.object(db_maintenance, "storage_history", AsyncMock(return_value=_history(None))), \
         patch.object(db_maintenance, "_measure_free_space", Mock(return_value=measured)):
        plan = await maintenance_plan(_db(_Ledger(rows=recent)), measure=True)
    articles, revisions = plan.tables
    assert articles.free_space.reclaimable_bytes == 120 * MB
    assert articles.full_vacuum.reasons == ["cooldown"]
    assert revisions.free_space is None and revisions.free_space_error == "pgstattuple_missing"
    assert plan.runs[0].action == "vacuum_full"


@pytest.mark.asyncio
async def test_ineligible_full_is_recorded_as_skipped_and_never_executes(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://example.invalid/db")
    monkeypatch.setenv("DB_VACUUM_FULL_ENABLED", "true")
    ledger = _Ledger()
    execute = Mock()
    with patch.object(db_maintenance, "storage_history", AsyncMock(return_value=_history(None))), \
         patch.object(db_maintenance, "_measure_free_space",
                      Mock(return_value={"articles": _free(1 * MB)})), \
         patch.object(db_maintenance, "_execute", execute):
        with pytest.raises(NotEligible) as raised:
            await db_maintenance.start_run(_db(ledger), "articles", "vacuum_full")
    assert raised.value.reasons == ["reclaim_too_small", "insufficient_headroom"]
    assert [row["status"] for row in ledger.inserts] == ["skipped"]
    execute.assert_not_called()


@pytest.mark.asyncio
async def test_plain_vacuum_records_run_then_executes_in_background(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://example.invalid/db")
    monkeypatch.delenv("DB_VACUUM_FULL_ENABLED", raising=False)
    ledger = _Ledger()
    calls = []
    with patch.object(db_maintenance, "_execute", lambda *args: calls.append(args[1:])):
        run = await db_maintenance.start_run(_db(ledger), "article_discoveries", "vacuum")
        for task in list(db_maintenance._tasks):
            await task
    assert run.status == "running" and ledger.inserts[0]["action"] == "vacuum"
    assert calls == [(run.id, "article_discoveries", "vacuum")]
    # Stale sweep then ledger prune ran before the insert.
    assert ledger.updates[0]["status"] == "interrupted"


@pytest.mark.asyncio
async def test_unique_running_conflict_is_busy(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://example.invalid/db")
    error = Exception("duplicate")
    error.code = "23505"
    with pytest.raises(MaintenanceBusy):
        await db_maintenance.start_run(_db(_Ledger(insert_error=error)), "articles", "vacuum")


@pytest.mark.asyncio
async def test_unknown_target_rejected_before_any_io(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://example.invalid/db")
    db = Mock(spec=[])
    for table, action in [("feeds", "vacuum"), ("articles; DROP", "vacuum"), ("articles", "cluster")]:
        with pytest.raises(ValueError):
            await db_maintenance.start_run(db, table, action)


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("ADMIN_API_KEY", "test-admin-key")
    app = FastAPI()
    app.include_router(router)
    ledger = _Ledger()
    app.dependency_overrides[get_client] = lambda: _db(ledger)
    return TestClient(app), ledger


def test_routes_require_admin_key(client):
    http, _ = client
    wrong = {"x-api-key": "wrong"}
    assert http.get("/admin/maintenance/plan", headers=wrong).status_code == 403
    assert http.post("/admin/maintenance/runs", json={"table": "articles", "action": "vacuum"},
                     headers=wrong).status_code == 403


@pytest.mark.parametrize("body", [
    {"table": "feeds", "action": "vacuum"},
    {"table": "articles", "action": "cluster"},
    {"table": "articles", "action": "vacuum", "extra": 1},
    {"table": "articles"},
])
def test_invalid_requests_are_422(client, body):
    http, ledger = client
    assert http.post("/admin/maintenance/runs", json=body, headers=KEY).status_code == 422
    assert ledger.inserts == []


def test_run_errors_map_to_status_codes(client, monkeypatch):
    http, ledger = client
    body = {"table": "articles", "action": "vacuum_full"}
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert http.post("/admin/maintenance/runs", json=body, headers=KEY).status_code == 503
    monkeypatch.setenv("DATABASE_URL", "postgresql://example.invalid/db")
    monkeypatch.delenv("DB_VACUUM_FULL_ENABLED", raising=False)
    response = http.post("/admin/maintenance/runs", json=body, headers=KEY)
    assert response.status_code == 409
    assert response.json()["detail"]["reasons"] == ["full_vacuum_disabled"]
    with patch("routers.admin_maintenance.start_run", AsyncMock(side_effect=NotEligible(["cooldown"]))):
        response = http.post("/admin/maintenance/runs", json=body, headers=KEY)
    assert response.status_code == 409 and response.json()["detail"]["reasons"] == ["cooldown"]
    with patch("routers.admin_maintenance.start_run", AsyncMock(side_effect=MaintenanceBusy())):
        response = http.post("/admin/maintenance/runs", json=body, headers=KEY)
    assert response.status_code == 409 and response.json()["detail"]["reasons"] == ["busy"]
    assert ledger.inserts == []


def test_plan_endpoint_passes_measure_flag(client):
    http, _ = client
    plan = AsyncMock(side_effect=lambda db, measure: {
        "observed_at": NOW.isoformat(), "database_bytes": 1, "quota_bytes": 2, "usage_ratio": 0.5,
        "level": "ok", "direct_connection": False, "full_vacuum_enabled": False,
        "free_space_measured": measure, "tables": [], "runs": []})
    with patch("routers.admin_maintenance.maintenance_plan", plan):
        assert http.get("/admin/maintenance/plan", headers=KEY).json()["free_space_measured"] is False
        assert http.get("/admin/maintenance/plan?measure=true", headers=KEY).json()["free_space_measured"] is True
