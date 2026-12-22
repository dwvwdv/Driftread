"""Shared feed-refresh logic: the due queue, adaptive backoff, and the health
bookkeeping that used to live inline in routers/admin.py.

Both the admin HTTP endpoints and the standalone scheduler (worker.py) drive
refreshes through refresh_one() / refresh_due() so failure counting, auto-archival
and interval backoff behave identically no matter what triggered the fetch.
"""
from __future__ import annotations

import asyncio
import hashlib
import html
import json
import logging
import re
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import TYPE_CHECKING, Literal
from urllib.parse import urlsplit

import httpx

from env_utils import env_flag, env_int
from rss_parser import fetch_and_parse_conditional
from services.articles import IngestResult, ingest_articles, reconcile_article_count
from services.feed_discovery import validate_fetch_url
from services.language import resolve_feed_language
from services.link_harvest import content_fingerprint
from services.source_identity import (
    MIRROR_MIN_ITEMS,
    canonical_item_urls,
    is_comment_feed,
    new_source_rejection,
)

if TYPE_CHECKING:
    from supabase import Client

logger = logging.getLogger(__name__)
AUTO_ARCHIVE_FAILURE_THRESHOLD = 10
_ADMISSION_LOCK = asyncio.Lock()
ADMISSION_EXCLUSION_PREFIX = "Excluded before admission"
DEFAULT_INTERVAL_MINUTES = 60
Outcome = Literal["new", "unchanged", "failed"]
Status = Literal["updated", "not_modified", "failed"]


def _env_int(name: str, default: int) -> int:
    return env_int(name, default)


def min_interval_minutes() -> int:
    return _env_int("FEED_REFRESH_MIN_INTERVAL_MINUTES", 15)


def max_interval_minutes() -> int:
    return _env_int("FEED_REFRESH_MAX_INTERVAL_MINUTES", 1440)


def batch_size() -> int:
    return _env_int("FEED_REFRESH_BATCH_SIZE", 50)


def concurrency() -> int:
    return _env_int("FEED_REFRESH_CONCURRENCY", 10)


def storage_limit_bytes() -> int:
    """Refresh pauses above this schema size; 0 disables the guard.

    The schema shares a Supabase project with other products: exceeding the
    plan's disk quota turns the whole project read-only, so new articles stop
    long before that. File sizes do not shrink after cleanup, so a pause lasts
    until an operator raises the limit or reclaims space with VACUUM FULL.
    See docs/CRAWLER_OPERATIONS.md「容量上限」.
    """
    return env_int("DRIFTREAD_STORAGE_LIMIT_MB", 250, minimum=0) * 1024 * 1024


def tick_seconds() -> int:
    return _env_int("FEED_REFRESH_TICK_SECONDS", 300)


def refresh_enabled() -> bool:
    return env_flag("FEED_REFRESH_ENABLED", True)


@dataclass(frozen=True)
class RefreshResult:
    feed_id: str
    status: Status
    new_articles: int = 0
    upserted: int = 0
    total_articles: int | None = None
    error: str | None = None
    archived: bool = False


def next_interval(current: int, outcome: Outcome) -> int:
    floor = min_interval_minutes()
    ceiling = max_interval_minutes()
    if ceiling < floor:
        ceiling = floor
    current = max(current or DEFAULT_INTERVAL_MINUTES, 1)
    if outcome == "new":
        candidate = max(floor, current // 2)
    else:
        candidate = max(current, floor) * 2
    return max(floor, min(ceiling, candidate))


def count_articles(db: "Client", feed_id: str) -> int:
    return reconcile_article_count(db, feed_id)


def items_fingerprint(articles) -> str:
    """Order-independent digest of everything ingestion would compare.

    Equal to the last stored fingerprint means the document carries exactly the
    items already written, so the ingest round trip (with full bodies) is
    skipped. Sources without ETag/Last-Modified are the ones this saves.
    """
    items = sorted(
        [a.url, content_fingerprint(a.content, a.summary), a.title, a.author,
         a.published_at.isoformat() if a.published_at else None]
        for a in articles if a.url
    )
    payload = json.dumps(items, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _begin(db: "Client", feed_id: str, at: str, diagnostics: dict) -> None:
    db.rpc("begin_feed_refresh", {
        "p_feed_id": feed_id, "p_at": at, "p_diagnostics": diagnostics,
    }).execute()


def _finish(db: "Client", feed_id: str, at: str, ok: bool, changes: dict) -> None:
    db.rpc("finish_feed_refresh", {
        "p_feed_id": feed_id, "p_at": at, "p_ok": ok, "p_changes": changes,
    }).execute()


_UNTITLED = "Untitled"


def _name_untitled_feed(db: "Client", feed: dict, parsed) -> None:
    """Give a source still catalogued as "Untitled" the title its feed now has.

    Titles are written once, at import; a feed imported before it named
    itself (or before untitled channels were named after their host) stayed
    "Untitled" for good. Only that exact placeholder is replaced — a title
    anyone set is never touched — and the update is conditional on it, so a
    rename in the meantime wins. Best effort: a failure here never fails the
    refresh.
    """
    current = feed.get("title")
    if current != _UNTITLED or not getattr(parsed, "has_title", False):
        return
    title = " ".join((parsed.title or "").split())[:200]
    if not title or title == _UNTITLED:
        return
    try:
        db.table("feeds").update({"title": title}).eq("id", str(feed.get("id"))).eq("title", _UNTITLED).execute()
    except Exception:
        logger.warning("Could not name untitled feed %s", feed.get("id"))


def _fill_feed_metadata(db: "Client", feed: dict, parsed) -> None:
    """Fill a source's missing description and site address from its feed.

    Like the title, both are written only at import, so a source imported
    before its feed carried them showed no description in the catalogue and
    no site link for good. Only empty fields are filled, each with an update
    conditional on it still being empty; a value anyone set is never
    replaced. Best effort, like _name_untitled_feed.
    """
    changes: dict[str, str] = {}
    description = " ".join((parsed.description or "").split())
    if not feed.get("description") and description:
        changes["description"] = html.unescape(re.sub(r"<[^>]+>", " ", description)).strip()[:1000]
    website = (parsed.website_url or "").strip()
    if not feed.get("website_url") and urlsplit(website).scheme in ("http", "https"):
        changes["website_url"] = website[:2048]
    for column, value in changes.items():
        if not value:
            continue
        try:
            db.table("feeds").update({column: value}).eq("id", str(feed.get("id"))).is_(column, "null").execute()
        except Exception:
            logger.warning("Could not fill %s for feed %s", column, feed.get("id"))


def select_due_feeds(db: "Client", limit: int) -> list[dict]:
    now = datetime.now(timezone.utc).isoformat()
    result = (
        db.table("feeds")
        .select("*")
        .is_("archived_at", "null")
        .lte("next_fetch_at", now)
        .order("next_fetch_at")
        .limit(limit)
        .execute()
    )
    return list(result.data or [])


def _schedule(interval: int, now: datetime) -> dict:
    return {
        "fetch_interval_minutes": interval,
        "next_fetch_at": (now + timedelta(minutes=interval)).isoformat(),
    }


async def refresh_one(db: "Client", feed: dict, *, force: bool = False) -> RefreshResult:
    """Re-fetch one feed, upsert articles, enrich language and update health."""
    feed_id = str(feed["id"])
    feed_url: str = feed["url"]

    # Persist the attempt before external I/O; a killed worker still leaves
    # evidence that an attempt started. Only successful fetch/parse advances ok.
    started = datetime.now(timezone.utc).isoformat()
    diagnostics = {"outcome": "in_progress", "at": started}
    await asyncio.to_thread(_begin, db, feed_id, started, diagnostics)
    try:
        safe_url = await validate_fetch_url(feed_url)
        retry_ingest = (feed.get("last_failure_reason") == "ingest_failed"
                        or (feed.get("last_fetch_result") or {}).get("outcome") == "ingest_failed")
        conditional = not force and feed.get("article_count") != 0 and not retry_ingest
        fetched = await fetch_and_parse_conditional(
            safe_url,
            etag=feed.get("etag") if conditional else None,
            last_modified=feed.get("last_modified") if conditional else None,
        )
    except Exception as exc:
        outcome = "fetch_failed"
        if isinstance(exc, (httpx.TimeoutException, TimeoutError)):
            outcome = "fetch_timeout"
        elif isinstance(exc, httpx.HTTPStatusError):
            outcome = "http_error"
            diagnostics["http_status"] = exc.response.status_code
        elif isinstance(exc, ValueError):
            outcome = "parse_failed"
        return await asyncio.to_thread(_record_failure, db, feed, diagnostics | {"outcome": outcome})

    try:
        return await _store_fetched(db, feed, fetched, diagnostics, force=force)
    except Exception:
        # A parsed HTTP response is not evidence that its articles were saved.
        # Do not persist database/provider exception payloads or validators from
        # an incomplete ingest; the next attempt must download the body again.
        logger.warning("Feed refresh failed: feed_id=%s stage=%s", feed_id, diagnostics.get("stage"))
        # The source answered; only our write failed. Its reachability
        # (last_ok_at) still advances, while health and backoff record failure.
        return await asyncio.to_thread(
            _record_failure, db, feed, diagnostics | {"outcome": "ingest_failed"}, fetched_ok=True,
        )


def _record_failure(db, feed, diagnostics, *, fetched_ok: bool = False) -> RefreshResult:
    now = datetime.now(timezone.utc)
    failures = (feed.get("consecutive_failures") or 0) + 1
    archived = failures >= AUTO_ARCHIVE_FAILURE_THRESHOLD
    outcome = diagnostics["outcome"]
    update = {
        "consecutive_failures": failures,
        "last_failure_at": now.isoformat(),
        "last_failure_reason": outcome,
        "last_fetch_result": diagnostics,
        "health_score": max(0, 100 - failures * 10),
        **_schedule(next_interval(feed.get("fetch_interval_minutes") or DEFAULT_INTERVAL_MINUTES, "failed"), now),
    }
    if archived:
        update["archived_at"] = now.isoformat()
    _finish(db, str(feed["id"]), now.isoformat(), fetched_ok, update)
    return RefreshResult(feed_id=str(feed["id"]), status="failed", error=outcome, archived=archived)


async def _store_fetched(db, feed, fetched, diagnostics, *, force: bool = False) -> RefreshResult:
    feed_id = str(feed["id"])
    feed_url = feed["url"]
    current_interval = feed.get("fetch_interval_minutes") or DEFAULT_INTERVAL_MINUTES

    now = datetime.now(timezone.utc)
    if fetched.not_modified:
        # feeds.article_count is maintained by the ingest/delete triggers; a
        # 304 neither reads nor rewrites the source's articles.
        total = feed.get("article_count")
        interval = next_interval(current_interval, "unchanged")
        diagnostics["stage"] = "completion_update"
        await asyncio.to_thread(_finish, db, feed_id, now.isoformat(), True, {
            "last_fetched_at": now.isoformat(),
            "consecutive_failures": 0,
            "health_score": 100,
            "last_failure_reason": None,
            "last_fetch_result": diagnostics | {"outcome": "not_modified", "stage": "complete", "total_articles": total},
            "etag": fetched.etag,
            "last_modified": fetched.last_modified,
            **_schedule(interval, now),
        })
        return RefreshResult(feed_id=feed_id, status="not_modified", total_articles=total)

    assert fetched.parsed is not None
    urls = [article.url for article in fetched.parsed.articles if article.url]
    diagnostics.update(entries_seen=len(fetched.parsed.articles),
                       missing_url=len(fetched.parsed.articles) - len(urls),
                       duplicate_entries=len(urls) - len(set(urls)))
    initial = not feed.get("last_fetched_at")
    # A row without the column comes from a database the migration has not
    # reached yet (worker started ahead of the api); keep the old behavior.
    gated = "admitted_at" in feed and not feed["admitted_at"]
    fingerprint = items_fingerprint(fetched.parsed.articles)
    retry_ingest = (feed.get("last_failure_reason") == "ingest_failed"
                    or (feed.get("last_fetch_result") or {}).get("outcome") == "ingest_failed")
    unchanged_items = (not force and not gated and not retry_ingest and bool(urls)
                       and feed.get("article_count") and fingerprint == feed.get("last_items_fingerprint"))
    if unchanged_items:
        stored = IngestResult(total=feed.get("article_count"))
        diagnostics["items_unchanged"] = True
    elif gated:
        # Until a source is admitted (enough stored items to have been
        # judged, or an administrator's override), every fetch re-runs the
        # gate. One process-wide lock covers the check and the write, so
        # aliases promoted together and refreshed in the same batch cannot
        # both pass before either stores its items.
        async with _ADMISSION_LOCK:
            diagnostics["stage"] = "admission"
            rejection = await asyncio.to_thread(_admission_rejection, db, feed_id, feed_url, fetched.parsed)
            if rejection:
                await asyncio.to_thread(_finish, db, feed_id, now.isoformat(), True, {
                    "archived_at": now.isoformat(),
                    "last_fetched_at": now.isoformat(),
                    "last_failure_reason": rejection,
                    "last_fetch_result": diagnostics | {"outcome": "excluded"},
                })
                logger.info("Archived %s before admission: %s", feed_url, rejection)
                return RefreshResult(feed_id=feed_id, status="failed", error=rejection, archived=True)
            diagnostics["stage"] = "ingest"
            stored = await _ingest(db, feed_id, fetched.parsed, initial)
    else:
        diagnostics["stage"] = "ingest"
        stored = await _ingest(db, feed_id, fetched.parsed, initial)
    total = stored.total if stored.total is not None else feed.get("article_count")
    new_articles = stored.inserted
    upserted = stored.touched
    outcome = "updated" if new_articles else "unchanged"
    if not fetched.parsed.articles:
        outcome = "empty_feed"
    elif not urls:
        outcome = "no_usable_entries"
    interval = next_interval(current_interval, "new" if new_articles else "unchanged")

    update = {
        "last_fetched_at": now.isoformat(),
        "consecutive_failures": 0,
        "health_score": 100,
        "last_failure_reason": None,
        "last_fetch_result": diagnostics | {"outcome": outcome, "stage": "complete", "upserted": upserted,
                                               "new_articles": new_articles, "total_articles": total},
        "etag": fetched.etag,
        "last_modified": fetched.last_modified,
        "last_items_fingerprint": fingerprint,
        **_schedule(interval, now),
    }
    if not unchanged_items:
        # Never overwrite an existing/manual classification with detector
        # output. Missing languages are filled from publisher metadata first,
        # then from a conservative text detector. Existing locale-ish values
        # are canonicalized to the same primary-language buckets used by
        # filters and recommendations.
        diagnostics["stage"] = "language"
        language = resolve_feed_language(fetched.parsed, existing=feed.get("language"))
        if language:
            update["language"] = language
    # Admit only after a fetch whose own items were enough to judge. The
    # stored total is not the evidence the gate saw: a feed that only ever
    # shows three items would otherwise be admitted unchecked once three
    # fetches had accumulated five articles.
    if gated and len(canonical_item_urls([a.url for a in fetched.parsed.articles])) >= MIRROR_MIN_ITEMS:
        update["admitted_at"] = now.isoformat()
    diagnostics["stage"] = "completion_update"
    await asyncio.to_thread(_finish, db, feed_id, now.isoformat(), True, update)
    await asyncio.to_thread(_name_untitled_feed, db, feed, fetched.parsed)
    await asyncio.to_thread(_fill_feed_metadata, db, feed, fetched.parsed)

    return RefreshResult(
        feed_id=feed_id,
        status="updated",
        new_articles=new_articles,
        upserted=upserted,
        total_articles=total,
    )


async def _ingest(db: "Client", feed_id: str, parsed, initial: bool) -> IngestResult:
    # Batch ingestion includes synchronous PostgREST calls and HTML parsing.
    # Keep worker heartbeat and other async refreshes responsive during it.
    return await asyncio.to_thread(
        ingest_articles, db, feed_id, parsed.articles,
        backfill=initial,
        backfill_reason="initial_fetch" if initial else None,
    )


def _admission_rejection(db: "Client", feed_id: str, feed_url: str, parsed) -> str | None:
    """Keep comment feeds and mirrors out before their items are stored.

    Candidate promotion and bulk JSON import never fetch, so the scheduled
    fetches are the only point that sees their items. A source someone
    already subscribed to is left alone: archiving it would silently empty
    that reader's subscription, and every subscribing path already ran this
    gate before creating the row.
    """
    if is_comment_feed(feed_url):
        rejection = ("comment_feed", None)
    else:
        rejection = new_source_rejection(
            db, [article.url for article in parsed.articles], exclude_feed_id=feed_id,
        )
    if not rejection:
        return None
    subscribers = (
        db.table("user_feeds").select("feed_id", count="exact", head=True)
        .eq("feed_id", feed_id).execute()
    )
    if getattr(subscribers, "count", None):
        return None
    kind, mirror = rejection
    if kind == "comment_feed":
        return f"{ADMISSION_EXCLUSION_PREFIX}: comment feed"
    return f"{ADMISSION_EXCLUSION_PREFIX}: duplicates existing source {mirror['feed_id']}"


def storage_exhausted(db: "Client") -> bool:
    limit = storage_limit_bytes()
    if not limit:
        return False
    used = db.rpc("schema_storage_bytes", {}).execute().data
    if type(used) is not int:
        raise RuntimeError("Schema size unavailable")
    if used >= limit:
        logger.warning(
            "Feed refresh paused: driftread schema files use %d MiB of the %d MiB limit "
            "(DRIFTREAD_STORAGE_LIMIT_MB). Cleanup alone does not shrink files: raise the "
            "limit or run VACUUM FULL off-peak (docs/RUNBOOK.md)",
            used // (1024 * 1024), limit // (1024 * 1024))
        return True
    return False


async def refresh_due(
    db: "Client", limit: int | None = None, max_concurrency: int | None = None,
    budget_seconds: float | None = None,
) -> list[RefreshResult]:
    """Drain due feeds in batches until none are due or the time budget ends.

    A fixed batch per tick capped throughput at limit/tick regardless of how
    fast fetches finished; draining keeps `max_concurrency` fetches busy. Each
    feed is attempted at most once per call even if its schedule did not move.
    """
    limit = limit or batch_size()
    max_concurrency = max_concurrency or concurrency()
    budget = (tick_seconds() * 0.8) if budget_seconds is None else budget_seconds
    deadline = time.monotonic() + budget
    if await asyncio.to_thread(storage_exhausted, db):
        return []
    semaphore = asyncio.Semaphore(max_concurrency)

    async def _guarded(feed: dict) -> RefreshResult:
        async with semaphore:
            return await refresh_one(db, feed)

    attempted: set[str] = set()
    results: list[RefreshResult] = []
    while True:
        selected = await asyncio.to_thread(select_due_feeds, db, limit)
        feeds = [feed for feed in selected if str(feed.get("id")) not in attempted]
        if not feeds:
            break
        attempted.update(str(feed.get("id")) for feed in feeds)
        settled = await asyncio.gather(
            *(_guarded(feed) for feed in feeds), return_exceptions=True
        )
        for feed, outcome in zip(feeds, settled):
            if isinstance(outcome, BaseException):
                logger.error("Unexpected error refreshing feed %s", feed.get("id"))
                results.append(
                    RefreshResult(
                        feed_id=str(feed.get("id")), status="failed", error="refresh_failed"
                    )
                )
            else:
                results.append(outcome)
        if len(selected) < limit or time.monotonic() >= deadline:
            break
    return results


def summarize(results: list[RefreshResult]) -> dict[str, int]:
    return {
        "processed": len(results),
        "updated": sum(1 for r in results if r.status == "updated"),
        "not_modified": sum(1 for r in results if r.status == "not_modified"),
        "failed": sum(1 for r in results if r.status == "failed"),
        "archived": sum(1 for r in results if r.archived),
        "new_articles": sum(r.new_articles for r in results),
    }
