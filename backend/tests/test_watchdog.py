"""services/watchdog.py: failure isolation and housekeeping cadence.

asyncio.to_thread is replaced with an inline coroutine so each pass is
counted on the event loop and the loop is stopped after a known number of
passes; setting the stop event from a worker thread raced the loop's own
stop check (see test_queue_worker's watchdog test).
"""
from __future__ import annotations

import asyncio
import logging
from types import SimpleNamespace

import pytest

from services import watchdog


class _Response:
    def __init__(self, data):
        self.data = data


class _Call:
    def __init__(self, client, name, params):
        self._client, self._name, self._params = client, name, params

    def execute(self):
        self._client.calls.append((self._name, self._params))
        outcome = self._client.outcomes.get(self._name)
        if isinstance(outcome, Exception):
            raise outcome
        return _Response(outcome)


class _Client:
    def __init__(self, outcomes):
        self.outcomes = outcomes
        self.calls: list[tuple[str, dict]] = []

    def rpc(self, name, params):
        return _Call(self, name, params)


def _inline_threads(monkeypatch, stop: asyncio.Event, db: _Client, passes: int):
    """Run to_thread work inline; set stop once `passes` watchdog RPCs ran."""

    async def inline(func, *args, **kwargs):
        try:
            return func(*args, **kwargs)
        finally:
            if sum(name == "watchdog_worker_operations" for name, _ in db.calls) >= passes:
                stop.set()

    monkeypatch.setattr(watchdog.asyncio, "to_thread", inline)
    monkeypatch.setattr(watchdog, "WATCHDOG_SECONDS", 0.001)


def _fake_clock(monkeypatch, *readings: float):
    """Replace only watchdog's clock: the event loop also reads time.monotonic."""
    clock = iter(readings)
    monkeypatch.setattr(watchdog, "time", SimpleNamespace(monotonic=lambda: next(clock)))


@pytest.mark.asyncio
async def test_prune_keeps_going_when_one_rpc_fails(caplog):
    db = _Client({"prune_source_reviews": RuntimeError("secret-dsn://x")})
    with caplog.at_level(logging.WARNING, logger="services.watchdog"):
        await watchdog.prune_review_payloads(db)
    assert [name for name, _ in db.calls] == ["prune_source_reviews", "prune_ai_receipts"]
    assert db.calls[1] == ("prune_ai_receipts", {"p_limit": 100})
    assert "RuntimeError" in caplog.text
    assert "secret-dsn" not in caplog.text


@pytest.mark.asyncio
async def test_watchdog_failure_is_logged_by_type_only_and_loop_continues(monkeypatch, caplog):
    stop = asyncio.Event()
    db = _Client({"watchdog_worker_operations": RuntimeError("password=hunter2")})
    monkeypatch.setattr(watchdog, "get_client", lambda: db)
    _inline_threads(monkeypatch, stop, db, passes=2)

    async def prune(_db):
        return None

    monkeypatch.setattr(watchdog, "prune_review_payloads", prune)
    with caplog.at_level(logging.WARNING, logger="services.watchdog"):
        await asyncio.wait_for(watchdog.run_watchdog(stop), 2)

    assert [name for name, _ in db.calls] == ["watchdog_worker_operations"] * 2
    assert caplog.text.count("Worker watchdog unavailable (RuntimeError)") == 2
    assert "hunter2" not in caplog.text


@pytest.mark.asyncio
async def test_quiet_sweep_logs_nothing(monkeypatch, caplog):
    stop = asyncio.Event()
    quiet = {"new_alerts": 0, "recovered": 0, "interrupted": 0, "reconciled": 0}
    db = _Client({"watchdog_worker_operations": quiet})
    monkeypatch.setattr(watchdog, "get_client", lambda: db)
    _inline_threads(monkeypatch, stop, db, passes=1)

    async def prune(_db):
        return None

    monkeypatch.setattr(watchdog, "prune_review_payloads", prune)
    with caplog.at_level(logging.WARNING, logger="services.watchdog"):
        await asyncio.wait_for(watchdog.run_watchdog(stop), 2)

    assert caplog.text == ""


@pytest.mark.asyncio
async def test_housekeeping_runs_once_per_interval(monkeypatch):
    stop = asyncio.Event()
    quiet = {"new_alerts": 0, "recovered": 0, "interrupted": 0, "reconciled": 0}
    db = _Client({"watchdog_worker_operations": quiet})
    monkeypatch.setattr(watchdog, "get_client", lambda: db)
    _inline_threads(monkeypatch, stop, db, passes=4)
    _fake_clock(monkeypatch, 0.0, 10.0, 899.0, 900.0)
    pruned = []

    async def prune(_db):
        pruned.append(True)

    monkeypatch.setattr(watchdog, "prune_review_payloads", prune)
    # Stop is set after the 4th RPC, before its housekeeping check, so only
    # passes 1–3 reach it: 0s runs, 10s and 899s are inside the interval.
    await asyncio.wait_for(watchdog.run_watchdog(stop), 2)
    assert len(pruned) == 1


@pytest.mark.asyncio
async def test_housekeeping_failure_does_not_stop_the_loop(monkeypatch, caplog):
    stop = asyncio.Event()
    quiet = {"new_alerts": 0, "recovered": 0, "interrupted": 0, "reconciled": 0}
    db = _Client({"watchdog_worker_operations": quiet})
    monkeypatch.setattr(watchdog, "get_client", lambda: db)
    _inline_threads(monkeypatch, stop, db, passes=3)
    _fake_clock(monkeypatch, 0.0, 1000.0, 2000.0)
    attempts = []

    async def prune(_db):
        attempts.append(True)
        raise ValueError("token=abc")

    monkeypatch.setattr(watchdog, "prune_review_payloads", prune)
    with caplog.at_level(logging.WARNING, logger="services.watchdog"):
        await asyncio.wait_for(watchdog.run_watchdog(stop), 2)

    assert len(db.calls) == 3
    assert len(attempts) == 2
    assert caplog.text.count("Review housekeeping unavailable (ValueError)") == 2
    assert "token=abc" not in caplog.text
