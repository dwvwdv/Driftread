from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from database import get_client
from routers.admin_operations import router
from services import operations
import worker
from tests.worker_fakes import MemoryQueue


@pytest.fixture(autouse=True)
def _durable_queue(monkeypatch):
    monkeypatch.setattr(worker, "JobQueue", MemoryQueue)

from services.discovery import CycleSummary
from services.feed_refresh import RefreshResult


@pytest.mark.asyncio
async def test_worker_records_partial_then_exception_then_success():
    stop = asyncio.Event()
    outcomes = [[RefreshResult(feed_id="f", status="failed")], RuntimeError("secret"), []]

    async def action(db):
        result = outcomes.pop(0)
        if not outcomes:
            stop.set()
        if isinstance(result, Exception):
            raise result
        return result

    db = MagicMock()
    with patch.object(worker, "get_client", return_value=db):
        await worker._run_loop(stop, "refresh", 0, action, worker.summarize)
    updates = [call.args[0] for call in db.table.return_value.update.call_args_list]
    assert [row["status"] for row in updates] == ["partial", "failed", "succeeded"]
    assert updates[1]["error"] == "RuntimeError"
    assert "secret" not in str(updates)


@pytest.mark.asyncio
async def test_discovery_caught_stage_failure_is_partial():
    stop = asyncio.Event()

    async def action(db):
        stop.set()
        return CycleSummary(errors=["probe"])

    db = MagicMock()
    with patch.object(worker, "get_client", return_value=db):
        await worker._run_loop(stop, "discovery", 0, action, worker.asdict)
    assert db.table.return_value.update.call_args.args[0]["status"] == "partial"


@pytest.mark.asyncio
async def test_heartbeat_progresses_during_long_cycle(monkeypatch):
    monkeypatch.setattr(operations, "HEARTBEAT_SECONDS", .01)
    db = MagicMock()
    stop = asyncio.Event()
    entered = asyncio.Event()
    release = asyncio.Event()

    async def action(db):
        entered.set()
        await release.wait()
        stop.set()
        return []

    with patch.object(worker, "get_client", return_value=db):
        task = asyncio.create_task(worker._run_loop(stop, "refresh", 0, action, worker.summarize))
        try:
            await asyncio.wait_for(entered.wait(), 1)
            initial = db.table.return_value.upsert.call_count
            for _ in range(100):
                if db.table.return_value.upsert.call_count >= initial + 2:
                    break
                await asyncio.sleep(.005)
            assert db.table.return_value.upsert.call_count >= initial + 2
            assert db.table.return_value.update.call_count == 0
        finally:
            release.set()
            await asyncio.wait_for(task, 2)
    assert db.table.return_value.upsert.call_args.args[0]["status"] == "stopped"


@pytest.mark.asyncio
async def test_telemetry_outage_does_not_stop_work():
    db = MagicMock()
    db.table.side_effect = RuntimeError("database down")
    stop = asyncio.Event()
    invoked = []

    async def action(db):
        invoked.append(True)
        stop.set()
        return []

    with patch.object(worker, "get_client", return_value=db):
        await worker._run_loop(stop, "refresh", 0, action, worker.summarize)
    assert invoked == [True]


def test_stale_workers_and_interrupted_runs_are_explicit():
    now = datetime(2026, 10, 8, tzinfo=timezone.utc)
    db = MagicMock()
    heartbeat = MagicMock()
    runs = MagicMock()
    extra = MagicMock()
    extra.select.return_value.order.return_value.limit.return_value.execute.return_value = SimpleNamespace(data=[])
    db.table.side_effect = lambda name: {"worker_heartbeats": heartbeat, "worker_runs": runs}.get(name, extra)
    heartbeat.select.return_value.gte.return_value.order.return_value.limit.return_value.execute.return_value = SimpleNamespace(data=[{
        "worker_id": "w", "status": "running", "heartbeat_at": (now - timedelta(seconds=91)).isoformat(),
    }])
    runs.select.return_value.order.return_value.limit.return_value.execute.return_value = SimpleNamespace(data=[
        {"id": "r", "worker_id": "w", "status": "running"},
        {"id": "ok", "worker_id": "w", "status": "succeeded"},
    ])
    db.rpc.side_effect = lambda name, params: MagicMock(
        execute=MagicMock(return_value=SimpleNamespace(data=[] if name == "latest_worker_runs" else {})))
    with patch.object(operations, "utcnow", return_value=now):
        result = operations.operations_status(db, 5)
    assert result["workers"][0]["stale"] is True
    assert result["recent_runs"][0]["status"] == "interrupted"
    assert result["recent_runs"][1]["status"] == "succeeded"
    assert result["recent_failures"] == 1
    runs.select.return_value.order.return_value.limit.assert_called_once_with(5)
    # Old worker images report no config: unknown, not "disabled".
    assert result["worker_config"] is None
    assert result["latest_runs"] == {kind: None for kind in operations.RUN_KINDS}


def test_latest_run_per_kind_and_newest_reported_worker_config():
    now = datetime(2026, 10, 22, tzinfo=timezone.utc)
    config = {"refresh_enabled": True, "discovery_deployment_enabled": True,
              "retention": {"enabled": False, "mode": "disabled", "days": 30,
                            "batch_size": 200, "interval_minutes": 1440}}
    db = MagicMock()
    heartbeat, runs, extra = MagicMock(), MagicMock(), MagicMock()
    extra.select.return_value.order.return_value.limit.return_value.execute.return_value = SimpleNamespace(data=[])
    db.table.side_effect = lambda name: {"worker_heartbeats": heartbeat, "worker_runs": runs}.get(name, extra)
    heartbeat.select.return_value.gte.return_value.order.return_value.limit.return_value.execute.return_value = SimpleNamespace(data=[
        {"worker_id": "old", "hostname": "h1", "status": "running", "heartbeat_at": now.isoformat()},
        {"worker_id": "new", "hostname": "h2", "status": "running", "config": config,
         "heartbeat_at": (now - timedelta(seconds=10)).isoformat()},
    ])
    runs.select.return_value.order.return_value.limit.return_value.execute.return_value = SimpleNamespace(data=[])
    retention_run = {"id": "ret", "worker_id": "gone", "kind": "retention", "status": "running"}
    rpc_calls = []

    def rpc(name, params):
        rpc_calls.append((name, params))
        data = {
            "latest_worker_runs": [dict(retention_run)],
            "article_ttl_activity": {"deleted": 1200, "average_delay_seconds": 1800},
        }.get(name, {})
        return MagicMock(execute=MagicMock(return_value=SimpleNamespace(data=data)))

    db.rpc.side_effect = rpc
    with patch.object(operations, "utcnow", return_value=now):
        result = operations.operations_status(db, 20)
    # One round-trip for every kind, not one query per kind.
    assert ("latest_worker_runs", {"p_kinds": list(operations.RUN_KINDS)}) in rpc_calls
    assert ("article_ttl_activity", {"p_since": (now - timedelta(hours=24)).isoformat()}) in rpc_calls
    assert result["article_ttl_24h"] == {"deleted": 1200, "average_delay_seconds": 1800}
    runs.select.return_value.eq.assert_not_called()
    # A run whose worker no longer heartbeats is interrupted, like the recent list.
    assert result["latest_runs"]["retention"]["status"] == "interrupted"
    assert result["latest_runs"]["storage"] is None
    assert result["worker_config"] == {"worker_id": "new", "hostname": "h2",
        "reported_at": (now - timedelta(seconds=10)).isoformat(), "stale": False,
        "status": "running", "config": config}


def test_scheduler_config_reflects_worker_env(monkeypatch):
    monkeypatch.setenv("ARTICLE_RETENTION_ENABLED", "yes")
    monkeypatch.setenv("ARTICLE_RETENTION_DAYS", "45")
    monkeypatch.setenv("ARTICLE_RETENTION_BATCH_SIZE", "5000")
    monkeypatch.setenv("ARTICLE_RETENTION_INTERVAL_MINUTES", "60")
    monkeypatch.setenv("FEED_REFRESH_ENABLED", "false")
    monkeypatch.setenv("FEED_DISCOVERY_ENABLED", "false")
    assert operations.scheduler_config() == {
        "refresh_enabled": False, "discovery_deployment_enabled": False,
        "retention": {"enabled": True, "mode": "apply", "days": 45, "batch_size": 1000,
                      "interval_minutes": 60}}
    # A misspelled boolean must read as disabled, as the scheduler itself does.
    monkeypatch.setenv("ARTICLE_RETENTION_ENABLED", "ture")
    assert operations.scheduler_config()["retention"]["mode"] == "disabled"


@pytest.mark.asyncio
async def test_every_loop_heartbeat_reports_parsed_config(monkeypatch):
    monkeypatch.setenv("ARTICLE_RETENTION_ENABLED", "false")
    stop = asyncio.Event()

    async def action(db):
        stop.set()
        return {"recorded": False}

    db = MagicMock()
    with patch.object(worker, "get_client", return_value=db):
        await worker._run_loop(stop, "storage", 0, action, lambda result: result)
    rows = [call.args[0] for call in db.table.return_value.upsert.call_args_list]
    assert rows and all(row["config"]["retention"]["enabled"] is False for row in rows)
    assert all(row["config"]["retention"]["mode"] == "disabled" for row in rows)


def test_admin_operations_requires_admin_key_and_bounds_response():
    app = FastAPI()
    app.include_router(router)
    db = MagicMock()
    app.dependency_overrides[get_client] = lambda: db
    with TestClient(app) as client, patch("routers.admin_operations.operations_status", return_value={"workers": []}) as status:
        assert client.get("/admin/operations").status_code == 422
        assert client.get("/admin/operations", headers={"X-API-Key": "wrong"}).status_code == 403
        status.assert_not_called()
        assert client.get("/admin/operations?limit=101", headers={"X-API-Key": "test-admin-key"}).status_code == 422
        result = client.get("/admin/operations?limit=5", headers={"X-API-Key": "test-admin-key"})
        assert result.status_code == 200
        status.assert_called_once_with(db, 5)


@pytest.mark.asyncio
async def test_discovery_caught_exception_survives_in_ledger_summary():
    from services.discovery import run_cycle
    from services.settings import SourceReviewValue

    with (
        patch("services.discovery_control.runtime_enabled", return_value=True),
        patch("services.discovery.build_host_index", side_effect=RuntimeError("private details")),
        patch("services.discovery.probe_due", return_value=[]),
        patch("services.discovery.auto_promote_due", return_value=[]),
        patch("services.discovery.promote_approved", return_value=[]),
        patch("services.discovery.load_source_review_settings", return_value=SourceReviewValue()),
        patch("services.discovery.backlog_state", return_value={"paused": False}),
    ):
        result = await run_cycle(MagicMock())
    assert result.errors == ["host_index"]
    assert "private details" not in str(result)


@pytest.mark.asyncio
async def test_retention_runs_when_other_schedulers_disabled(monkeypatch):
    monkeypatch.setenv("FEED_REFRESH_ENABLED", "false")
    monkeypatch.setenv("FEED_DISCOVERY_ENABLED", "false")
    monkeypatch.setenv("ARTICLE_RETENTION_ENABLED", "true")

    async def immediate(stop):
        return None

    with (
        patch.object(worker, "run_forever", side_effect=immediate) as refresh,
        patch.object(worker, "run_discovery_forever") as discovery,
        patch.object(worker, "run_retention_forever", side_effect=immediate) as retention,
        patch.object(worker, "run_storage_forever", side_effect=immediate),
        patch.object(worker, "run_source_review_forever", side_effect=immediate),
        patch.object(worker, "run_article_cap_forever", side_effect=immediate) as cap,
        patch.object(worker, "run_article_ttl_forever", side_effect=immediate) as ttl,
    ):
        assert await worker.main() == 0
    retention.assert_called_once()
    cap.assert_called_once()
    ttl.assert_called_once()
    # Refresh's switch is an admin runtime setting: the loop runs and gates itself.
    refresh.assert_called_once()
    discovery.assert_not_called()


@pytest.mark.asyncio
@pytest.mark.parametrize("discovery", ["false", "true"])
async def test_retention_disabled_does_not_run_with_refresh(monkeypatch, discovery):
    # #117: Compose defaults retention on; an explicit false switches off only
    # retention, never refresh, discovery or review monitoring. The retention
    # loop is still started and checks its (admin runtime) switch each cycle.
    monkeypatch.setenv("FEED_REFRESH_ENABLED", "true")
    monkeypatch.setenv("FEED_DISCOVERY_ENABLED", discovery)
    monkeypatch.setenv("ARTICLE_RETENTION_ENABLED", "false")

    async def immediate(stop):
        return None

    with (
        patch.object(worker, "run_forever", side_effect=immediate) as refresh,
        patch.object(worker, "run_discovery_forever", side_effect=immediate) as found,
        patch.object(worker, "run_retention_forever", side_effect=immediate) as retention,
        patch.object(worker, "run_storage_forever", side_effect=immediate),
        patch.object(worker, "run_source_review_forever", side_effect=immediate) as review,
        patch.object(worker, "run_article_cap_forever", side_effect=immediate) as cap,
        patch.object(worker, "run_article_ttl_forever", side_effect=immediate) as ttl,
    ):
        assert await worker.main() == 0
    retention.assert_called_once()
    # The cap is a hot-reloaded setting, independent of the retention env.
    cap.assert_called_once()
    ttl.assert_called_once()
    refresh.assert_called_once()
    review.assert_called_once()
    assert found.call_count == (discovery == "true")


@pytest.mark.asyncio
async def test_retention_cycle_records_compaction_summary_and_stops(monkeypatch):
    from services.retention import RetentionSummary

    monkeypatch.setenv("ARTICLE_RETENTION_ENABLED", "true")

    stop = asyncio.Event()
    db = MagicMock()

    async def compact(db):
        stop.set()
        return RetentionSummary(eligible=2, compacted=2, content_bytes=100, dry_run=False)

    with (
        patch.object(worker, "get_client", return_value=db),
        patch.object(worker, "scheduled_compaction", side_effect=compact),
    ):
        await asyncio.wait_for(worker.run_retention_forever(stop), 2)
    row = db.table.return_value.update.call_args.args[0]
    assert row["status"] == "succeeded"
    assert row["summary"]["compacted"] == 2


@pytest.mark.asyncio
async def test_retention_loop_waits_while_its_switch_is_off(monkeypatch):
    monkeypatch.delenv("ARTICLE_RETENTION_ENABLED", raising=False)
    stop = asyncio.Event()
    with (
        patch.object(worker, "get_client", return_value=MagicMock()),
        patch.object(worker, "scheduled_compaction", AsyncMock()) as compact,
        patch.object(worker, "POLL_SECONDS", 0.01),
    ):
        task = asyncio.create_task(worker.run_retention_forever(stop))
        await asyncio.sleep(0.1)
        stop.set()
        await asyncio.wait_for(task, 2)
    compact.assert_not_awaited()
