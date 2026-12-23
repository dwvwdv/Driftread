"""Standalone background scheduler.

Runs as its own container from the same image as the API (see the `worker`
service in docker-compose.yml). Keeping it out of the API process means its work
doesn't compete with request handling and the API can be scaled to multiple
replicas without every replica re-fetching the same feeds.

Scheduler loops share one event loop and one stop signal:

- **refresh** polls the due queue so imported feeds keep getting new articles;
- **discovery** mines the article corpus for outbound links, probes the resulting
  hosts for feeds, and fills the review queue;
- **source_review** prepares bounded candidate samples and runs the selected
  review engine; it stays idle until the hot-reloaded review setting is enabled,
  independently of discovery's deployment and runtime switches;
- **retention** compacts a bounded batch of eligible old bodies. It runs only
  when ARTICLE_RETENTION_ENABLED is explicitly true; docker-compose.yml supplies
  true by default (#117), the code default without Compose stays off.
- **article_cap** deletes the oldest unprotected articles of sources above the
  per-source cap. Like source_review it always runs and re-reads the
  hot-reloaded article.cap setting (enabled by default) before each batch.
- **article_ttl** expires old unprotected article rows independently, re-reading
  the opt-in article.ttl setting (disabled by default) before each batch.
- **storage** records daily aggregate history while any scheduler is enabled.

Network waits yield to other loops and a separate heartbeat task. Synchronous
ingestion database calls and bounded HTML parsing can still briefly block this
shared event loop; the heartbeat does not claim isolation from those bursts.

Deliberately does not run migrations — the API container does that on startup,
and the worker waits for it via compose's `depends_on: service_healthy`.
"""
from __future__ import annotations

import asyncio
import logging
import os
import signal
import sys
from dataclasses import asdict
from datetime import datetime, timezone

from database import get_client
from services import runtime_config
from services.discovery import run_cycle
from services.discovery_config import discovery_enabled
from services.discovery_config import tick_seconds as discovery_tick_seconds
from services.feed_refresh import refresh_due, refresh_enabled, summarize, tick_seconds
from services.operations import OperationsRecorder, scheduler_config
from services.storage_history import record_storage_snapshot, SAMPLE_CHECK_SECONDS
from services.job_queue import JobQueue, POLL_SECONDS, RENEW_SECONDS
from services.settings import load_source_review_settings
from services.discovery_control import can_start as discovery_can_start
from services.article_cap import (
    TICK_SECONDS as ARTICLE_CAP_TICK_SECONDS, article_cap_enabled, scheduled_enforcement,
)
from services.article_ttl import (
    TICK_SECONDS as ARTICLE_TTL_TICK_SECONDS, article_ttl_enabled, scheduled_expiry,
)
from services.retention import (
    retention_enabled, scheduled_compaction, tick_seconds as retention_tick_seconds,
)

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger("driftread.worker")
SHUTDOWN_SECONDS = 20
MIN_IDLE_SECONDS = 1
MAX_IDLE_SECONDS = 900
SOURCE_REVIEW_TICK_SECONDS = 60


class LeaseLost(RuntimeError):
    """The action must not acknowledge or renew a job it no longer owns."""


async def _leased_action(queue, job, action, db):
    task = asyncio.create_task(action(db))

    async def renew():
        while True:
            await asyncio.sleep(RENEW_SECONDS)
            try:
                renewed = await queue.renew(job)
            except Exception:
                # A failed renew leaves ownership uncertain. Do not immediately
                # retry work that a cancelled database thread may still finish.
                raise LeaseLost() from None
            if not renewed:
                raise LeaseLost()

    renewal = asyncio.create_task(renew())
    try:
        ready, _ = await asyncio.wait({task, renewal}, timeout=job.timeout_seconds,
                                    return_when=asyncio.FIRST_COMPLETED)
        if not ready:
            raise asyncio.TimeoutError()
        if renewal in ready:
            # Includes a database outage: continue only while ownership is known.
            await renewal
        return await task
    finally:
        task.cancel()
        renewal.cancel()
        await asyncio.gather(task, renewal, return_exceptions=True)


def _install_signal_handlers(stop: asyncio.Event) -> None:
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        try:
            loop.add_signal_handler(sig, stop.set)
        except NotImplementedError:  # pragma: no cover - non-Unix platforms
            signal.signal(sig, lambda *_: stop.set())


async def _sleep(stop: asyncio.Event, seconds: float) -> None:
    try:
        await asyncio.wait_for(stop.wait(), timeout=seconds)
    except asyncio.TimeoutError:
        pass


def _idle_seconds(next_at: datetime | None) -> float:
    """Sleep until the next queued occurrence, bounded so a lost wake-up heals."""
    if next_at is None:
        return POLL_SECONDS
    remaining = (next_at - datetime.now(timezone.utc)).total_seconds()
    return min(MAX_IDLE_SECONDS, max(MIN_IDLE_SECONDS, remaining))


async def _run_loop(stop: asyncio.Event, kind: str, interval, action, summary_of,
                    can_start=None) -> None:
    """`interval` is seconds, or a function returning seconds so an admin
    change to a tick setting applies from the next poll."""
    db = get_client()
    # Every loop reports the parsed env so the admin sees the worker's real
    # ARTICLE_RETENTION_ENABLED even while the retention loop is not running.
    recorder = OperationsRecorder(db, kind, scheduler_config())
    queue = JobQueue(db)
    done = asyncio.Event()
    pulse = asyncio.create_task(recorder.pulse(done))
    logger.info("%s worker started (tick=%ds)", kind, interval() if callable(interval) else interval)
    try:
        while not stop.is_set():
            next_at = None
            try:
                # Admin overrides of environment knobs (services/runtime_config.py).
                if runtime_config.stale():
                    await asyncio.to_thread(runtime_config.load, db)
                # A disabled hot-reloaded feature keeps its heartbeat but
                # leaves queued/running retry state intact until re-enabled.
                # In particular, it never starts sampling or paid requests.
                allowed = await can_start(db) if can_start else True
                if not allowed:
                    await _sleep(stop, POLL_SECONDS)
                    continue
                if stop.is_set():
                    break
                # One round trip: expired-lease sweep, periodic singleton and
                # claim. The API watchdog also sweeps leases while this sleeps.
                job, next_at = await queue.poll(
                    kind, recorder.worker_id, interval() if callable(interval) else interval)
            except Exception:
                logger.warning("%s queue or settings unavailable; no work started", kind)
                job = None
            if job is None:
                await _sleep(stop, _idle_seconds(next_at))
                continue
            if stop.is_set():
                # The claim can commit concurrently with SIGTERM. Do not start
                # new work; let its lease expire and the sweep return it safely.
                break
            run_id = await recorder.begin()
            try:
                result = await _leased_action(queue, job, action, db)
                summary = summary_of(result)
                if kind == "refresh":
                    failed = summary.get("failed", 0)
                    errors = []
                elif kind == "discovery":
                    failed = sum(summary.get(stage, {}).get("failed", 0)
                                 for stage in ("directory", "harvest", "probe"))
                    errors = summary.get("errors", [])
                elif kind == "source_review":
                    failed = summary.get("failed", 0)
                    errors = summary.get("errors", [])
                else:  # Retention, cap and storage RPC errors raise; there are no stages.
                    failed = 0
                    errors = []
                await recorder.finish(run_id, "partial" if failed or errors else "succeeded",
                                      summary, "; ".join(errors) or None)
                # Partial results already contain domain-level retry scheduling.
                # Retrying the entire cycle here would count failures twice.
                if not await queue.finish(job, True):
                    logger.warning("%s job acknowledgement rejected", kind)
                logger.info("%s cycle: %s", kind, summary)
            except asyncio.CancelledError:
                await recorder.finish(run_id, "cancelled")
                raise
            except LeaseLost:
                await recorder.finish(run_id, "cancelled", error="LeaseLost")
                logger.warning("%s job lease lost; acknowledgement skipped", kind)
            except Exception as exc:
                await recorder.finish(run_id, "failed", error=type(exc).__name__)
                # Persist only the exception class, never external URLs/secrets.
                logger.error("%s cycle failed (%s)", kind, type(exc).__name__)
                try:
                    await queue.finish(job, False, type(exc).__name__)
                except Exception:
                    logger.warning("%s job acknowledgement unavailable", kind)
    finally:
        done.set()
        try:
            await asyncio.wait_for(pulse, timeout=5)
        except asyncio.TimeoutError:
            logger.warning("%s final heartbeat timed out", kind)
        logger.info("%s worker stopped", kind)


async def _refresh_allowed(db) -> bool:
    return refresh_enabled()


async def _retention_allowed(db) -> bool:
    return retention_enabled()


async def run_forever(stop: asyncio.Event | None = None) -> None:
    """Poll due feeds while persisting cycle outcomes and an independent heartbeat."""
    await _run_loop(stop or asyncio.Event(), "refresh", tick_seconds, refresh_due, summarize,
                    can_start=_refresh_allowed)


async def run_discovery_forever(stop: asyncio.Event | None = None) -> None:
    """Discovery is independent of refresh, including its ledger and heartbeat."""
    await _run_loop(stop or asyncio.Event(), "discovery", discovery_tick_seconds, run_cycle, asdict,
                    can_start=discovery_can_start)


async def run_retention_forever(stop: asyncio.Event | None = None) -> None:
    """Opt-in bounded compaction uses its own timer and ledger, like refresh."""
    await _run_loop(
        stop or asyncio.Event(), "retention", retention_tick_seconds,
        scheduled_compaction, lambda result: result.model_dump() if result else {},
        can_start=_retention_allowed,
    )


async def run_article_cap_forever(stop: asyncio.Event | None = None) -> None:
    """Bounded per-source eviction, gated by the article.cap setting."""
    await _run_loop(
        stop or asyncio.Event(), "article_cap", ARTICLE_CAP_TICK_SECONDS,
        scheduled_enforcement, lambda result: result.model_dump() if result else {},
        can_start=article_cap_enabled,
    )


async def run_article_ttl_forever(stop: asyncio.Event | None = None) -> None:
    """Independent opt-in expiry, gated by the current article.ttl setting."""
    await _run_loop(
        stop or asyncio.Event(), "article_ttl", ARTICLE_TTL_TICK_SECONDS,
        scheduled_expiry, lambda result: result.model_dump() if result else {},
        can_start=article_ttl_enabled,
    )


async def run_storage_forever(stop: asyncio.Event) -> None:
    """Hourly durable checks capture only the first sample of each UTC day."""
    await _run_loop(stop, "storage", SAMPLE_CHECK_SECONDS, record_storage_snapshot, lambda result: result)


async def _source_review_enabled(db) -> bool:
    settings = await asyncio.to_thread(load_source_review_settings, db)
    return settings.enabled


async def _prepare_source_reviews(db):
    # Import lazily; review policy is checked again before each new action.
    from services.source_review import prepare_due_reviews
    from services.ai_runtime import prune_receipts
    await prune_receipts(db)
    return await prepare_due_reviews(db, limit=10)


async def run_source_review_forever(stop: asyncio.Event | None = None) -> None:
    """Observe source.review independently of discovery deployment and pause."""
    await _run_loop(
        stop or asyncio.Event(), "source_review", SOURCE_REVIEW_TICK_SECONDS,
        _prepare_source_reviews, lambda result: result, can_start=_source_review_enabled,
    )


async def main() -> int:
    stop = asyncio.Event()
    _install_signal_handlers(stop)

    # Persisted enable flags are always monitored so operators can toggle
    # review, article cap, article TTL, refresh and retention (now admin
    # runtime settings) without restarting the worker. Discovery stays behind
    # the deployment ceiling FEED_DISCOVERY_ENABLED, read from the environment.
    try:
        await asyncio.to_thread(runtime_config.load, get_client())
    except Exception:
        # Each loop reloads before its first cycle; start with the environment.
        logger.warning("Runtime settings unavailable at startup; using the environment")
    loops = [run_storage_forever(stop), run_source_review_forever(stop),
             run_article_cap_forever(stop), run_article_ttl_forever(stop),
             run_forever(stop), run_retention_forever(stop)]
    if discovery_enabled():
        loops.append(run_discovery_forever(stop))

    # return_exceptions=True is load-bearing: a bare gather propagates the first
    # exception and leaves the sibling task running and unawaited — an orphaned
    # loop inside a process that thinks it is dying.
    tasks = [asyncio.create_task(loop) for loop in loops]
    def stop_on_failure(task):
        if not task.cancelled() and task.exception() is not None:
            stop.set()
    for task in tasks:
        task.add_done_callback(stop_on_failure)
    settled_task = asyncio.gather(*tasks, return_exceptions=True)
    stopping = asyncio.create_task(stop.wait())
    try:
        await asyncio.wait({settled_task, stopping}, return_when=asyncio.FIRST_COMPLETED)
        if stopping.done() and not settled_task.done():
            try:
                await asyncio.wait_for(asyncio.shield(settled_task), SHUTDOWN_SECONDS)
            except asyncio.TimeoutError:
                logger.warning("Worker drain timed out; unfinished leases left for recovery")
                for task in tasks:
                    task.cancel()
        settled = await settled_task
    finally:
        stopping.cancel()
        await asyncio.gather(stopping, return_exceptions=True)
    failures = [r for r in settled if isinstance(r, BaseException)
                and not isinstance(r, asyncio.CancelledError)]
    for exc in failures:
        logger.error("Worker loop terminated", exc_info=exc)

    # Non-zero when a loop died, so compose's `restart: on-failure` recovers it.
    # A failed *cycle* never reaches here — each loop absorbs those itself.
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
