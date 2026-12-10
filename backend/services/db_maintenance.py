"""Administrator-approved VACUUM and threshold-gated VACUUM FULL (#120 P1/P2).

VACUUM cannot run inside a transaction block, so it never goes through an RPC:
a dedicated autocommit connection on DATABASE_URL runs one fixed statement on an
allow-listed Driftread table. Plain VACUUM (ANALYZE) takes SHARE UPDATE
EXCLUSIVE and does not block reads or writes. VACUUM FULL takes ACCESS EXCLUSIVE
and rewrites the table, so it is off unless DB_VACUUM_FULL_ENABLED is set, is
never scheduled, never retried, and is refused unless a fresh pgstattuple
measurement shows enough reclaimable space and enough quota headroom for the
rewrite. See docs/CRAWLER_OPERATIONS.md「Autovacuum 調參與資料庫維護」 and
docs/RUNBOOK.md「有條件 VACUUM FULL（#120 P2）」.
"""
from __future__ import annotations

import asyncio
import logging
import os
from datetime import datetime, timedelta, timezone
from typing import Literal

import psycopg2
from psycopg2 import sql
from pydantic import BaseModel, Field

from services.db_capacity import CapacityLevel, capacity_level, quota_bytes
from services.storage_history import storage_history

logger = logging.getLogger(__name__)

TABLES = ("articles", "article_discoveries", "article_revisions")
Action = Literal["vacuum", "vacuum_full"]
TableName = Literal["articles", "article_discoveries", "article_revisions"]

MIN_RECLAIM_BYTES = 16 * 1024 * 1024
MIN_RECLAIM_RATIO = 0.2
# The rewrite holds a new copy of the live heap, TOAST and indexes until it
# commits; keep a margin for WAL and concurrent writes.
HEADROOM_FACTOR = 1.2
FULL_COOLDOWN = timedelta(hours=24)
LOCK_TIMEOUT = "3s"
MEASURE_TIMEOUT = "60s"
STATEMENT_TIMEOUTS = {"vacuum": "30min", "vacuum_full": "10min"}
# Longer than any statement timeout: a 'running' row older than this lost its
# API process (the server cancels the statement via client_connection_check).
STALE_AFTER = timedelta(minutes=45)
LEDGER_DAYS = 180
LOCK_NAME = "driftread:db-maintenance"

_tasks: set[asyncio.Task] = set()


class MaintenanceUnavailable(Exception):
    """DATABASE_URL is missing; maintenance needs a direct connection."""


class FullVacuumDisabled(Exception):
    pass


class MaintenanceBusy(Exception):
    pass


class NotEligible(Exception):
    def __init__(self, reasons: list[str]):
        super().__init__("VACUUM FULL is not eligible")
        self.reasons = reasons


class FreeSpace(BaseModel):
    """pgstattuple_approx over heap and TOAST; indexes are not measured."""

    approx_free_bytes: int = Field(ge=0)
    dead_tuple_bytes: int = Field(ge=0)
    scanned_percent: float = Field(ge=0)
    reclaimable_bytes: int = Field(ge=0)


class FullVacuumAssessment(BaseModel):
    eligible: bool
    reasons: list[str]
    reclaimable_bytes: int | None = None
    required_headroom_bytes: int | None = None
    available_headroom_bytes: int


class TablePlan(BaseModel):
    name: str
    total_bytes: int
    index_bytes: int
    n_live_tup: int | None = None
    n_dead_tup: int | None = None
    vacuum_trigger_dead: int | None = None
    autovacuum_tuned: bool | None = None
    last_vacuum: datetime | None = None
    last_autovacuum: datetime | None = None
    autovacuum_count: int | None = None
    free_space: FreeSpace | None = None
    free_space_error: str | None = None
    full_vacuum: FullVacuumAssessment


class MaintenanceRun(BaseModel):
    id: str
    table_name: str
    action: Action
    status: Literal["running", "succeeded", "failed", "skipped", "interrupted"]
    reasons: list[str] = []
    table_bytes_before: int | None = None
    table_bytes_after: int | None = None
    database_bytes_before: int | None = None
    database_bytes_after: int | None = None
    error_code: str | None = None
    started_at: datetime
    finished_at: datetime | None = None


class MaintenancePlan(BaseModel):
    observed_at: datetime
    database_bytes: int
    quota_bytes: int
    usage_ratio: float
    level: CapacityLevel
    database_bytes_per_day: float | None = None
    projected_days_to_quota: float | None = None
    direct_connection: bool
    full_vacuum_enabled: bool
    free_space_measured: bool
    tables: list[TablePlan]
    runs: list[MaintenanceRun]


def vacuum_full_enabled() -> bool:
    """Fail-closed: only an explicit true value enables the rewrite."""
    return os.getenv("DB_VACUUM_FULL_ENABLED", "").strip().lower() in {"1", "true", "yes", "on"}


def _dsn() -> str:
    return os.getenv("DATABASE_URL", "").strip()


def _connect(timeout: str):
    conn = psycopg2.connect(_dsn(), connect_timeout=5)
    conn.autocommit = True
    with conn.cursor() as cur:
        # Values are module constants, never request input.
        cur.execute("SELECT set_config('statement_timeout', %s, false)", (timeout,))
        cur.execute("SELECT set_config('lock_timeout', %s, false)", (LOCK_TIMEOUT,))
    return conn


def _error_code(exc: BaseException) -> str:
    code = getattr(exc, "pgcode", None)
    return code if code else type(exc).__name__[:64]


def _measure_free_space(tables: list[str]) -> dict[str, FreeSpace | str]:
    """pgstattuple_approx per table, as the DATABASE_URL role. Never raises."""
    if not _dsn():
        return {t: "database_url_missing" for t in tables}
    try:
        conn = _connect(MEASURE_TIMEOUT)
    except psycopg2.Error as exc:
        logger.warning("Maintenance measurement connection failed (sqlstate=%s)", exc.pgcode)
        return {t: "connection_failed" for t in tables}
    out: dict[str, FreeSpace | str] = {}
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT n.nspname FROM pg_extension e JOIN pg_namespace n "
                        "ON n.oid=e.extnamespace WHERE e.extname='pgstattuple'")
            row = cur.fetchone()
            if not row:
                return {t: "pgstattuple_missing" for t in tables}
            fn = sql.SQL("{}.pgstattuple_approx").format(sql.Identifier(row[0]))
            for table in tables:
                try:
                    cur.execute(sql.SQL(
                        "SELECT s.approx_free_space, s.dead_tuple_len, s.scanned_percent, s.table_len "
                        "FROM {}(%s::regclass) s").format(fn), (f"driftread.{table}",))
                    free, dead, scanned, heap_len = cur.fetchone()
                    cur.execute("SELECT reltoastrelid FROM pg_class WHERE oid=%s::regclass",
                                (f"driftread.{table}",))
                    toast = cur.fetchone()[0]
                    if toast:
                        cur.execute(sql.SQL(
                            "SELECT s.approx_free_space, s.dead_tuple_len, s.scanned_percent, s.table_len "
                            "FROM {}(%s::oid::regclass) s").format(fn), (toast,))
                        t_free, t_dead, t_scanned, t_len = cur.fetchone()
                        total_len = heap_len + t_len
                        scanned = (scanned * heap_len + t_scanned * t_len) / total_len if total_len else 0
                        free, dead = free + t_free, dead + t_dead
                    out[table] = FreeSpace(approx_free_bytes=int(free), dead_tuple_bytes=int(dead),
                                           scanned_percent=float(scanned),
                                           reclaimable_bytes=int(free) + int(dead))
                except psycopg2.Error as exc:
                    logger.warning("pgstattuple_approx failed for %s (sqlstate=%s)", table, exc.pgcode)
                    out[table] = ("permission_denied" if exc.pgcode == "42501"
                                  else "lock_timeout" if exc.pgcode == "55P03" else "measurement_failed")
    finally:
        conn.close()
    return out


def assess_full(total_bytes: int, free_space: FreeSpace | None, database_bytes: int, quota: int,
                last_full_at: datetime | None, now: datetime, enabled: bool) -> FullVacuumAssessment:
    """Every gate is independent so the admin sees all reasons at once."""
    available = max(quota - database_bytes, 0)
    reasons: list[str] = []
    if not enabled:
        reasons.append("full_vacuum_disabled")
    if last_full_at is not None and now - last_full_at < FULL_COOLDOWN:
        reasons.append("cooldown")
    if free_space is None:
        reasons.append("free_space_unmeasured")
        return FullVacuumAssessment(eligible=False, reasons=reasons, available_headroom_bytes=available)
    reclaimable = min(free_space.reclaimable_bytes, total_bytes)
    required = int((total_bytes - reclaimable) * HEADROOM_FACTOR)
    if reclaimable < max(MIN_RECLAIM_BYTES, MIN_RECLAIM_RATIO * total_bytes):
        reasons.append("reclaim_too_small")
    if available < required:
        reasons.append("insufficient_headroom")
    return FullVacuumAssessment(eligible=not reasons, reasons=reasons, reclaimable_bytes=reclaimable,
                                required_headroom_bytes=required, available_headroom_bytes=available)


def _recent_runs(db, limit: int = 20) -> list[MaintenanceRun]:
    rows = db.table("db_maintenance_runs").select(
        "id,table_name,action,status,reasons,table_bytes_before,table_bytes_after,"
        "database_bytes_before,database_bytes_after,error_code,started_at,finished_at"
    ).order("started_at", desc=True).limit(limit).execute().data or []
    return [MaintenanceRun.model_validate(row) for row in rows]


def _last_full(runs: list[MaintenanceRun]) -> dict[str, datetime]:
    last: dict[str, datetime] = {}
    for run in runs:
        if run.action == "vacuum_full" and run.status == "succeeded" and run.finished_at:
            last.setdefault(run.table_name, run.finished_at)
    return last


async def maintenance_plan(db, measure: bool = False, only: str | None = None) -> MaintenancePlan:
    """Catalog statistics always; pgstattuple only when `measure` is set."""
    now = datetime.now(timezone.utc)
    stats, runs, history = await asyncio.gather(
        asyncio.to_thread(lambda: db.rpc("table_storage_stats", {}).execute().data),
        asyncio.to_thread(_recent_runs, db),
        storage_history(db, 14),
    )
    database = int(stats["database_bytes"])
    quota = quota_bytes()
    picked = [t for t in stats["tables"] if t["name"] in TABLES and (only is None or t["name"] == only)]
    measured = (await asyncio.to_thread(_measure_free_space, [t["name"] for t in picked])
                if measure else {})
    enabled = vacuum_full_enabled()
    last_full = _last_full(runs)
    tables = []
    for t in picked:
        result = measured.get(t["name"])
        free = result if isinstance(result, FreeSpace) else None
        tables.append(TablePlan(
            name=t["name"], total_bytes=t["total_bytes"], index_bytes=t["index_bytes"],
            n_live_tup=t.get("n_live_tup"), n_dead_tup=t.get("n_dead_tup"),
            vacuum_trigger_dead=t.get("vacuum_trigger_dead"), autovacuum_tuned=t.get("autovacuum_tuned"),
            last_vacuum=t.get("last_vacuum"), last_autovacuum=t.get("last_autovacuum"),
            autovacuum_count=t.get("autovacuum_count"), free_space=free,
            free_space_error=result if isinstance(result, str) else None,
            full_vacuum=assess_full(t["total_bytes"], free, database, quota,
                                    last_full.get(t["name"]), now, enabled)))
    rate = history.growth.database_bytes_per_day if history.growth else None
    days = (quota - database) / rate if rate and rate > 0 and database < quota else None
    return MaintenancePlan(
        observed_at=now, database_bytes=database, quota_bytes=quota, usage_ratio=database / quota,
        level=capacity_level(database, quota), database_bytes_per_day=rate,
        projected_days_to_quota=days, direct_connection=bool(_dsn()),
        full_vacuum_enabled=enabled, free_space_measured=measure, tables=tables, runs=runs)


def _sweep_and_prune(db) -> None:
    now = datetime.now(timezone.utc)
    db.table("db_maintenance_runs").update({
        "status": "interrupted", "finished_at": now.isoformat(), "error_code": "Interrupted",
    }).eq("status", "running").lt("started_at", (now - STALE_AFTER).isoformat()).execute()
    db.table("db_maintenance_runs").delete().lt(
        "started_at", (now - timedelta(days=LEDGER_DAYS)).isoformat()).execute()


def _insert_run(db, row: dict) -> MaintenanceRun:
    try:
        data = db.table("db_maintenance_runs").insert(row).execute().data
    except Exception as exc:
        # The partial unique index admits one 'running' row (PostgREST 409/23505).
        if "23505" in str(getattr(exc, "code", "")) or "23505" in str(exc):
            raise MaintenanceBusy() from None
        raise
    return MaintenanceRun.model_validate(data[0])


async def start_run(db, table: str, action: str) -> MaintenanceRun:
    """Validate, gate and record a run, then execute it in the background."""
    if table not in TABLES or action not in STATEMENT_TIMEOUTS:
        raise ValueError("Unsupported maintenance target")
    if not _dsn():
        raise MaintenanceUnavailable()
    if action == "vacuum_full" and not vacuum_full_enabled():
        raise FullVacuumDisabled()
    await asyncio.to_thread(_sweep_and_prune, db)
    estimate = None
    if action == "vacuum_full":
        # Re-measure on every request; a stale preview never authorises a rewrite.
        plan = await maintenance_plan(db, measure=True, only=table)
        if not plan.tables:
            raise ValueError("Unsupported maintenance target")
        assessment = plan.tables[0].full_vacuum
        estimate = assessment.model_dump()
        if not assessment.eligible:
            await asyncio.to_thread(_insert_run, db, {
                "table_name": table, "action": action, "status": "skipped",
                "reasons": assessment.reasons, "estimate": estimate,
                "finished_at": datetime.now(timezone.utc).isoformat()})
            raise NotEligible(assessment.reasons)
    run = await asyncio.to_thread(_insert_run, db, {
        "table_name": table, "action": action, "status": "running", "estimate": estimate})
    task = asyncio.create_task(asyncio.to_thread(_execute, db, run.id, table, action))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return run


def _execute(db, run_id: str, table: str, action: str) -> None:
    """One statement on a dedicated connection; failures are recorded, not retried."""
    result: dict = {}
    conn = None
    try:
        conn = _connect(STATEMENT_TIMEOUTS[action])
        with conn.cursor() as cur:
            # The server cancels the statement if this process disappears.
            cur.execute("SELECT set_config('client_connection_check_interval', '5s', false)")
            cur.execute("SELECT pg_try_advisory_lock(hashtextextended(%s, 0))", (LOCK_NAME,))
            if not cur.fetchone()[0]:
                raise MaintenanceBusy()
            target = f"driftread.{table}"
            cur.execute("SELECT pg_total_relation_size(%s::regclass), pg_database_size(current_database())",
                        (target,))
            result["table_bytes_before"], result["database_bytes_before"] = cur.fetchone()
            options = sql.SQL("FULL, ANALYZE" if action == "vacuum_full" else "ANALYZE")
            cur.execute(sql.SQL("VACUUM ({}) {}.{}").format(
                options, sql.Identifier("driftread"), sql.Identifier(table)))
            cur.execute("SELECT pg_total_relation_size(%s::regclass), pg_database_size(current_database())",
                        (target,))
            result["table_bytes_after"], result["database_bytes_after"] = cur.fetchone()
        result["status"] = "succeeded"
    except Exception as exc:  # Recorded below; the admin decides whether to retry.
        result["status"] = "failed"
        result["error_code"] = _error_code(exc)
        logger.error("Maintenance %s on %s failed (%s)", action, table, result["error_code"])
    finally:
        if conn is not None:
            conn.close()  # Also releases the session advisory lock.
    result["finished_at"] = datetime.now(timezone.utc).isoformat()
    try:
        db.table("db_maintenance_runs").update(result).eq("id", run_id).eq("status", "running").execute()
    except Exception:
        logger.exception("Maintenance ledger update failed for run %s", run_id)
