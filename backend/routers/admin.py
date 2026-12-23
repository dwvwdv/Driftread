from __future__ import annotations
import asyncio
import os
import secrets
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from supabase import Client

from database import get_client
from models import (
    CategoryRename,
    DiscoverImportRequest,
    Feed,
    AdminFeed,
    FeedHealthSummary,
    FeedRefreshResult,
    ImportFeedsRequest,
    PaginatedAdminFeeds,
    RefreshDueSummary,
    SourceMetadataUpdate,
)
from rss_parser import fetch_and_parse
from services.feed_discovery import DiscoveryError, validate_fetch_url
from services.language import resolve_feed_language
from services.source_visibility import clean_fetched_metadata, screen_new_source
from utils import escape_postgrest_literal
from services.feed_refresh import (
    ADMISSION_EXCLUSION_PREFIX,
    AUTO_ARCHIVE_FAILURE_THRESHOLD,  # noqa: F401  (re-exported for existing importers)
    batch_size,
    concurrency,
    refresh_due,
    refresh_one,
    summarize,
)

router = APIRouter(prefix="/admin", tags=["admin"])


def _require_api_key(
    x_api_key: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
    x_manage_session: str | None = Header(default=None),
) -> None:
    # Browser management always uses the account two-step console session path.
    # Never fall back to a machine key when management credentials are supplied.
    if authorization is not None or x_manage_session is not None:
        from services.manage_auth import require_session
        require_session(authorization, x_manage_session)
        return
    if x_api_key is None:
        raise HTTPException(status_code=422, detail=[{
            "type": "missing", "loc": ["header", "x-api-key"], "msg": "Field required",
        }])
    expected = os.getenv("ADMIN_API_KEY", "")
    # compare_digest() requires ASCII-only str (raises TypeError otherwise);
    # comparing as UTF-8 bytes accepts any header value instead of 500ing.
    if not expected or not secrets.compare_digest(
        x_api_key.encode("utf-8"), expected.encode("utf-8")
    ):
        raise HTTPException(status_code=403, detail="Invalid API key")


# Public alias so routers/admin_discovery.py doesn't have to import a private
# name. The underscore version stays for the existing call sites in this file.
require_api_key = _require_api_key


@router.post("/feeds", response_model=list[Feed], dependencies=[Depends(_require_api_key)])
def import_feeds(
    body: ImportFeedsRequest,
    db: Client = Depends(get_client),
) -> list[Feed]:
    created: list[Feed] = []
    now = datetime.now(timezone.utc).isoformat()
    for feed_in in body.feeds:
        # Omitted defaults must not reset an existing administrator-selected
        # role/fulltext policy on a legacy JSON reimport. PostgreSQL supplies
        # defaults when the URL is new.
        data = feed_in.model_dump(exclude_unset=True)
        # Fetching inline would make a bulk import of hundreds of feeds time
        # out; mark them due instead and let the scheduler do the first fetch.
        data["next_fetch_at"] = now
        result = (
            db.table("feeds")
            .upsert(data, on_conflict="url")
            .execute()
        )
        if result.data:
            created.append(Feed(**result.data[0]))
    return created


@router.patch("/feeds/{feed_id}/source", response_model=AdminFeed, dependencies=[Depends(_require_api_key)])
def update_source_metadata(
    feed_id: UUID,
    body: SourceMetadataUpdate,
    db: Client = Depends(get_client),
) -> AdminFeed:
    from services.discovery_candidates import normalize_tags, sanitize_text
    from services.language import normalize_language_code

    updates = body.model_dump(exclude_unset=True)
    if "title" in updates:
        updates["title"] = sanitize_text(updates["title"])
        if not updates["title"]:
            raise HTTPException(status_code=422, detail="Title cannot be empty")
    if "category" in updates:
        updates["category"] = sanitize_text(updates["category"], 100)
    if "tags" in updates:
        updates["tags"] = normalize_tags(updates["tags"])
    if "language" in updates and updates["language"] is not None:
        language = normalize_language_code(updates["language"])
        if not language:
            raise HTTPException(status_code=422, detail="Language must be a code like zh or en")
        updates["language"] = language
    query = db.table("feeds")
    result = (query.update(updates) if updates else query.select("*")).eq("id", str(feed_id)).execute()
    if not result or not result.data:
        raise HTTPException(status_code=404, detail="Feed not found")
    return AdminFeed(**result.data[0])


@router.get("/feeds/source-health", dependencies=[Depends(_require_api_key)])
def source_health_overview(db: Client = Depends(get_client)) -> dict:
    from services.source_health import summarize_source_health

    # PostgREST has a row cap: page explicitly so missing sources cannot make
    # an incomplete cohort look healthy. This endpoint is admin-only.
    sources: list[dict] = []
    offset = 0
    while True:
        rows = db.table("feeds").select(
            "id,participation_mode,signal_group,archived_at,fetch_interval_minutes,last_fetch_at,last_ok_at"
        ).is_("archived_at", "null").order("id").range(offset, offset + 499).execute()
        batch = rows.data or []
        sources.extend(batch)
        if len(batch) < 500:
            break
        offset += 500
    return summarize_source_health(sources, datetime.now(timezone.utc))


@router.patch("/feeds/{feed_id}/archive", response_model=Feed, dependencies=[Depends(_require_api_key)])
def archive_feed(
    feed_id: UUID,
    db: Client = Depends(get_client),
) -> Feed:
    result = db.table("feeds").select("*").eq("id", str(feed_id)).maybe_single().execute()
    # postgrest-py has shipped versions where maybe_single().execute() returns
    # bare None on 0 rows instead of a response object with data=None; guard
    # both shapes rather than relying on result.data alone.
    if not result or not result.data:
        raise HTTPException(status_code=404, detail="Feed not found")

    now = datetime.now(timezone.utc).isoformat()
    updated = (
        db.table("feeds")
        .update({"archived_at": now})
        .eq("id", str(feed_id))
        .execute()
    )
    return Feed(**updated.data[0])


@router.patch("/feeds/{feed_id}/unarchive", response_model=Feed, dependencies=[Depends(_require_api_key)])
def unarchive_feed(
    feed_id: UUID,
    db: Client = Depends(get_client),
) -> Feed:
    result = db.table("feeds").select("*").eq("id", str(feed_id)).maybe_single().execute()
    if not result or not result.data:
        raise HTTPException(status_code=404, detail="Feed not found")

    changes: dict = {"archived_at": None}
    if (result.data.get("last_failure_reason") or "").startswith(ADMISSION_EXCLUSION_PREFIX):
        # Unarchiving a source the admission gate excluded overrides it;
        # without this the next fetch would exclude it again.
        changes["admitted_at"] = datetime.now(timezone.utc).isoformat()
    updated = (
        db.table("feeds")
        .update(changes)
        .eq("id", str(feed_id))
        .execute()
    )
    return Feed(**updated.data[0])


@router.post(
    "/feeds/{feed_id}/refresh",
    response_model=FeedRefreshResult,
    dependencies=[Depends(_require_api_key)],
)
async def refresh_feed(
    feed_id: UUID,
    db: Client = Depends(get_client),
) -> FeedRefreshResult:
    feed_result = await asyncio.to_thread(
        lambda: db.table("feeds").select("*").eq("id", str(feed_id)).maybe_single().execute()
    )
    if not feed_result or not feed_result.data:
        raise HTTPException(status_code=404, detail="Feed not found")

    # All the fetch / health / backoff bookkeeping lives in feed_refresh so the
    # scheduler behaves identically to this endpoint.
    result = await refresh_one(db, feed_result.data, force=True)
    if result.status == "failed":
        raise HTTPException(status_code=502, detail="Failed to fetch feed")

    return FeedRefreshResult(
        inserted=result.upserted,
        feed_id=feed_id,
        status=result.status,
        new_articles=result.new_articles,
        total_articles=result.total_articles,
    )


@router.post("/feeds/from-url", response_model=Feed, dependencies=[Depends(_require_api_key)])
async def import_feed_from_url(
    body: DiscoverImportRequest,
    db: Client = Depends(get_client),
) -> Feed:
    """API-key gated alternative to /discover/import: import a single feed by URL."""
    try:
        safe_url = await validate_fetch_url(body.feed_url)
    except DiscoveryError as e:
        raise HTTPException(status_code=400, detail=str(e))
    try:
        parsed = await fetch_and_parse(safe_url)
    except Exception:
        raise HTTPException(status_code=400, detail="Failed to fetch feed")
    screened = await asyncio.to_thread(screen_new_source, db, safe_url, parsed)
    if screened and screened[0] == "comment_feed":
        raise HTTPException(status_code=422, detail="Comment feeds cannot be imported")
    if screened:
        raise HTTPException(
            status_code=409,
            detail=f"Feed duplicates existing source {screened[1]['id']}",
        )

    feed_data = clean_fetched_metadata({
        "title": parsed.title,
        "url": safe_url,
        "description": parsed.description,
        "website_url": parsed.website_url,
        "language": await asyncio.to_thread(resolve_feed_language, parsed),
        # Metadata only here — the scheduler picks it up immediately and does
        # the first article fetch.
        "next_fetch_at": datetime.now(timezone.utc).isoformat(),
    })
    result = await asyncio.to_thread(
        lambda: db.table("feeds").upsert(feed_data, on_conflict="url").execute()
    )
    if not result.data:
        raise HTTPException(status_code=500, detail="Failed to upsert feed")
    return Feed(**result.data[0])


@router.post(
    "/feeds/refresh-due",
    response_model=RefreshDueSummary,
    dependencies=[Depends(_require_api_key)],
)
async def refresh_due_feeds(
    limit: int | None = Query(None, ge=1, le=500),
    max_concurrency: int | None = Query(None, ge=1, le=20),
    db: Client = Depends(get_client),
) -> RefreshDueSummary:
    """Run one batch of the due queue.

    The worker container does this on a timer; this endpoint exists to kick a
    cycle by hand and to let a deployment without the worker drive refreshes
    from an external scheduler. Unlike the worker it never drains further
    batches (budget 0): `limit` bounds the request, so it finishes well inside
    a reverse proxy's timeout and an external scheduler sees a real result.

    Both bounds default to the FEED_REFRESH_* env values when omitted.
    """
    results = await refresh_due(
        db,
        limit=limit or batch_size(),
        max_concurrency=max_concurrency or concurrency(),
        budget_seconds=0,
    )
    return RefreshDueSummary(**summarize(results))


@router.get("/feeds", response_model=PaginatedAdminFeeds, dependencies=[Depends(_require_api_key)])
def list_all_feeds(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    archived: bool | None = None,
    search: str | None = Query(default=None, max_length=200),
    db: Client = Depends(get_client),
) -> PaginatedAdminFeeds:
    """Paginated list of every feed, archived included.

    `search` narrows to feeds whose title or address contains the text,
    case-insensitively — the inventory runs to thousands of rows, too many to
    page through for one source. Quoted with escape_postgrest_literal like the
    public catalogue's search (docs/SECURITY.md「改動時要注意的事」).

    The public GET /feeds hides archived rows and the other admin lists are
    filtered by health or archival, so nothing could enumerate the whole
    catalog — which an external scheduler needs.
    """
    offset = (page - 1) * page_size
    query = db.table("feeds").select("*", count="exact")
    if archived is True:
        query = query.not_.is_("archived_at", "null")
    elif archived is False:
        query = query.is_("archived_at", "null")
    if search and search.strip():
        pattern = escape_postgrest_literal(f"%{search.strip()}%")
        query = query.or_(f"title.ilike.{pattern},url.ilike.{pattern}")

    result = (
        query.range(offset, offset + page_size - 1)
        .order("next_fetch_at")
        .execute()
    )
    return PaginatedAdminFeeds(
        items=[AdminFeed(**row) for row in result.data],
        total=result.count or 0,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/feeds/unhealthy",
    response_model=list[FeedHealthSummary],
    dependencies=[Depends(_require_api_key)],
)
def list_unhealthy_feeds(
    threshold: int = 50,
    limit: int = Query(200, ge=1, le=1000),
    db: Client = Depends(get_client),
) -> list[FeedHealthSummary]:
    """List feeds with health_score below threshold, ordered worst-first."""
    rows = (
        db.table("feeds")
        .select(
            "id,title,url,health_score,consecutive_failures,"
            "last_failure_at,last_failure_reason,last_fetched_at"
        )
        .lte("health_score", threshold)
        .is_("archived_at", "null")
        .order("health_score")
        .limit(limit)
        .execute()
    )
    return [FeedHealthSummary(**row) for row in rows.data]


@router.get("/feeds/archived", response_model=list[AdminFeed], dependencies=[Depends(_require_api_key)])
def list_archived_feeds(
    limit: int = Query(200, ge=1, le=1000),
    db: Client = Depends(get_client),
) -> list[AdminFeed]:
    result = (
        db.table("feeds")
        .select("*")
        .not_.is_("archived_at", "null")
        .order("archived_at", desc=True)
        .limit(limit)
        .execute()
    )
    return [AdminFeed(**row) for row in result.data]


# ── category cleanup ─────────────────────────────────────────────────────────
# Categories are free text (an import, an approval or a source edit each type
# one), so one topic drifts into several spellings and splits the catalogue's
# category filter. These two endpoints let an admin see the spellings and fold
# one into another. Archived sources are included, so restoring one later does
# not bring an old spelling back.

_CATEGORY_PAGE = 1000


@router.get("/feeds/categories", dependencies=[Depends(_require_api_key)])
def category_counts(db: Client = Depends(get_client)) -> dict:
    counts: dict[str, int] = {}
    offset = 0
    while True:
        rows = (db.table("feeds").select("category").not_.is_("category", "null")
                .order("id").range(offset, offset + _CATEGORY_PAGE - 1).execute()).data or []
        for row in rows:
            name = row.get("category")
            if name:
                counts[name] = counts.get(name, 0) + 1
        if len(rows) < _CATEGORY_PAGE:
            break
        offset += _CATEGORY_PAGE
    items = sorted(({"category": k, "count": v} for k, v in counts.items()),
                   key=lambda item: (-item["count"], item["category"]))
    return {"items": items}


@router.post("/feeds/categories/rename", dependencies=[Depends(_require_api_key)])
def rename_category(body: CategoryRename, db: Client = Depends(get_client)) -> dict:
    """Rename one category on every source that has it; renaming onto an
    existing category merges the two. An empty target clears the category."""
    from services.discovery_candidates import sanitize_text

    target = sanitize_text(body.to, 100) or None
    if target == body.from_:
        return {"updated": 0}
    result = (db.table("feeds").update({"category": target})
              .eq("category", body.from_).execute())
    return {"updated": len(result.data or [])}


def _feed_tags(db: Client):
    offset = 0
    while True:
        rows = (db.table("feeds").select("id,tags").order("id")
                .range(offset, offset + _CATEGORY_PAGE - 1).execute()).data or []
        yield from rows
        if len(rows) < _CATEGORY_PAGE:
            return
        offset += _CATEGORY_PAGE


@router.get("/feeds/tags", dependencies=[Depends(_require_api_key)])
def tag_counts(db: Client = Depends(get_client)) -> dict:
    """Every tag on the catalogue (archived sources included) with its source count."""
    counts: dict[str, int] = {}
    for row in _feed_tags(db):
        for tag in row.get("tags") or []:
            if isinstance(tag, str) and tag:
                counts[tag] = counts.get(tag, 0) + 1
    items = sorted(({"tag": k, "count": v} for k, v in counts.items()),
                   key=lambda item: (-item["count"], item["tag"]))
    return {"items": items}


@router.post("/feeds/tags/rename", dependencies=[Depends(_require_api_key)])
def rename_tag(body: CategoryRename, db: Client = Depends(get_client)) -> dict:
    """Rename one tag on every source; onto an existing tag merges them (the
    source keeps one copy), an empty target removes the tag."""
    from services.discovery_candidates import normalize_tags, sanitize_text

    target = sanitize_text(body.to, 100) or None
    if target == body.from_:
        return {"updated": 0}
    updated = 0
    for row in list(_feed_tags(db)):
        tags = row.get("tags") or []
        if body.from_ not in tags:
            continue
        replaced = [target if tag == body.from_ else tag for tag in tags]
        new_tags = normalize_tags([tag for tag in replaced if tag])
        db.table("feeds").update({"tags": new_tags}).eq("id", row["id"]).execute()
        updated += 1
    return {"updated": updated}
