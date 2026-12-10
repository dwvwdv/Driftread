"""Durable PostgreSQL queue adapter. RPC failures never fall back to local work.

Each RPC is one database transaction. Producers changing domain data should call
enqueue_background_job from their SQL transaction rather than two HTTP calls.
"""
from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import datetime

LEASE_SECONDS = 120
RENEW_SECONDS = 30
# How often a loop re-reads a disabled hot-reloaded switch, and the wait after
# an unavailable queue. Idle loops otherwise sleep until the next due job.
POLL_SECONDS = 30
TIMEOUT_SECONDS = {"refresh": 900, "discovery": 1800, "retention": 900, "source_review": 900,
                   "storage": 300, "article_cap": 900, "article_ttl": 900, "storage_guard": 300}


@dataclass(frozen=True)
class Job:
    id: str
    token: str
    kind: str
    attempts: int
    payload: dict
    timeout_seconds: int = 1800


class JobQueue:
    def __init__(self, db):
        self.db = db

    async def _rpc(self, name: str, params: dict):
        result = await asyncio.to_thread(lambda: self.db.rpc(name, params).execute())
        return result.data

    async def enqueue(self, kind: str, interval: int) -> str:
        return await self._rpc("enqueue_background_job", {
            "p_kind": kind, "p_singleton_key": "scheduler", "p_repeat_seconds": interval,
            "p_timeout_seconds": TIMEOUT_SECONDS[kind],
        })

    async def poll(self, kind: str, worker_id: str, interval: int) -> tuple[Job | None, datetime | None]:
        """Reconcile, ensure the periodic singleton and claim in one round trip."""
        data = await self._rpc("poll_background_job", {
            "p_kind": kind, "p_worker_id": worker_id, "p_lease_seconds": LEASE_SECONDS,
            "p_repeat_seconds": interval, "p_timeout_seconds": TIMEOUT_SECONDS[kind],
        }) or {}
        row = data.get("job")
        job = None if not row else Job(str(row["id"]), str(row["lease_token"]), row["kind"],
                                        row["attempts"], row["payload"], row["timeout_seconds"])
        nxt = data.get("next_available_at")
        return job, datetime.fromisoformat(nxt.replace("Z", "+00:00")) if nxt else None

    async def claim(self, kind: str, worker_id: str) -> Job | None:
        rows = await self._rpc("claim_background_job", {
            "p_kind": kind, "p_worker_id": worker_id, "p_lease_seconds": LEASE_SECONDS,
        })
        if not rows:
            return None
        row = rows[0]
        return Job(str(row["id"]), str(row["lease_token"]), row["kind"],
                   row["attempts"], row["payload"], row["timeout_seconds"])

    async def renew(self, job: Job) -> bool:
        return await self._rpc("renew_background_job", {
            "p_id": job.id, "p_token": job.token, "p_lease_seconds": LEASE_SECONDS,
        }) is True

    async def finish(self, job: Job, succeeded: bool, error: str | None = None) -> bool:
        return await self._rpc("finish_background_job", {
            "p_id": job.id, "p_token": job.token, "p_succeeded": succeeded,
            "p_error": error,
        }) is True

    async def reconcile(self) -> int:
        return await self._rpc("reconcile_background_jobs", {"p_limit": 100})
