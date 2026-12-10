"""Database size versus the configured quota (#120 P1).

Shared by the API (maintenance plan, dashboard alert) and the worker (TTL/cap
catch-up). Reads one catalog-level size; never scans a table. See
docs/CRAWLER_OPERATIONS.md「Autovacuum 調參與資料庫維護」.
"""
from __future__ import annotations

import asyncio
import logging
from typing import Literal

from env_utils import env_int

DEFAULT_QUOTA_MB = 500  # Supabase Free plan database size.
MIN_QUOTA_MB = 50
WARNING_RATIO = 0.8
CRITICAL_RATIO = 0.9

logger = logging.getLogger(__name__)

CapacityLevel = Literal["ok", "warning", "critical", "exceeded"]


def quota_bytes() -> int:
    """DATABASE_QUOTA_MB; typos and values below 50 fall back to 500 MB."""
    return env_int("DATABASE_QUOTA_MB", DEFAULT_QUOTA_MB, minimum=MIN_QUOTA_MB) * 1024 * 1024


def capacity_level(database_bytes: int, quota: int) -> CapacityLevel:
    ratio = database_bytes / quota
    if ratio >= 1:
        return "exceeded"
    if ratio >= CRITICAL_RATIO:
        return "critical"
    if ratio >= WARNING_RATIO:
        return "warning"
    return "ok"


async def database_bytes(db) -> int:
    result = await asyncio.to_thread(lambda: db.rpc("database_capacity", {}).execute())
    value = result.data
    if type(value) is not int or value < 0:
        raise RuntimeError("Invalid database_capacity RPC result")
    return value


async def under_pressure_or_false(db) -> bool:
    """True at warning or above; a failed probe never triggers extra deletes."""
    try:
        return capacity_level(await database_bytes(db), quota_bytes()) != "ok"
    except Exception as exc:
        logger.warning("Database capacity probe failed (%s)", type(exc).__name__)
        return False
