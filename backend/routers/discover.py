import asyncio
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from supabase import Client

from auth import AuthUser, get_current_user
from database import get_client
from models import (
    DiscoveredFeed,
    DiscoverImportRequest,
    DiscoverRequest,
    DiscoverResponse,
    Feed,
)
from rate_limit import rate_limit
from rss_parser import fetch_and_parse
from services.articles import ingest_articles, reconcile_article_count
from services.language import resolve_feed_language
from services.source_visibility import import_readable_source, screen_new_source
from services.feed_discovery import DiscoveryError, discover_feeds, validate_fetch_url

router = APIRouter(prefix="/discover", tags=["discover"])

# DiscoveryError messages are written for logs and tests (English, with the
# host or limit in them). What the reader sees on /discover is this instead,
# matched on the message's fixed prefix; anything unrecognised falls back to a
# generic line rather than echoing the internal text.
_DISCOVERY_MESSAGES: tuple[tuple[str, str], ...] = (
    ("Empty URL", "請輸入網址"),
    ("Unsupported scheme", "只支援 http 與 https 網址"),
    ("URL missing host", "網址缺少網域"),
    ("Refusing to", "這個網址指向內部網路，不能抓取"),
    ("DNS resolution", "找不到這個網域，請確認網址是否正確"),
    ("Blocked by crawl policy", "這個網站不允許抓取"),
    ("Response exceeds", "網頁太大，無法分析"),
    ("Too many redirects", "網址轉址太多次，無法分析"),
    ("Redirect", "網址轉址不完整，無法分析"),
)


def _reader_message(error: DiscoveryError) -> str:
    text = str(error)
    for prefix, message in _DISCOVERY_MESSAGES:
        if text.startswith(prefix):
            return message
    return "無法分析這個網址"


def _existing_feed_ids(db: Client, feed_urls: set[str]) -> dict[str, str]:
    """Blocking PostgREST lookups run off the event loop (see the caller)."""
    existing: dict[str, str] = {}
    for feed_url in feed_urls:
        row = db.table("feeds").select("id,url").eq("participation_mode", "normal").eq("url", feed_url).maybe_single().execute()
        if row and row.data:
            existing[row.data["url"]] = row.data["id"]
    return existing


@router.post(
    "",
    response_model=DiscoverResponse,
    dependencies=[Depends(rate_limit("discover"))],
)
async def discover(
    body: DiscoverRequest,
    db: Client = Depends(get_client),
) -> DiscoverResponse:
    try:
        candidates = await discover_feeds(body.url)
    except DiscoveryError as e:
        raise HTTPException(status_code=400, detail=_reader_message(e))

    # feed_url is lifted straight out of remote HTML (<link rel="alternate">
    # hrefs on whatever page body.url points at — see _extract_feed_links()),
    # so it's attacker-influenced third-party text, not something this app
    # authored. A single .in_("url", feed_urls) call would splice every one of
    # those strings into one PostgREST filter's comma/paren-delimited value
    # list — the same class of filter-injection PR #14 fixed for .or_(), just
    # reachable through .in_()'s list serialization instead of hand-built
    # string concatenation (docs/SECURITY.md #24). Looking each URL up on its
    # own via .eq().maybe_single() keeps every third-party string out of
    # PostgREST's filter mini-language entirely, matching the pattern
    # services/discovery_candidates.py already uses for the same reason.
    existing = await asyncio.to_thread(_existing_feed_ids, db, {c.feed_url for c in candidates})

    result = [
        DiscoveredFeed(
            feed_url=c.feed_url,
            title=c.title,
            website_url=c.website_url,
            already_exists=c.feed_url in existing,
            existing_feed_id=UUID(existing[c.feed_url]) if c.feed_url in existing else None,
        )
        for c in candidates
    ]
    return DiscoverResponse(source_url=body.url, candidates=result)


@router.post(
    "/import",
    response_model=Feed,
    dependencies=[Depends(rate_limit("discover_import"))],
)
async def discover_and_import(
    body: DiscoverImportRequest,
    # Requires a permanent account: this writes straight into the global
    # `feeds` catalog (title/description/language are attacker-influenced
    # third-party text lifted from whatever body.feed_url serves — see the
    # comment on discover() above). Rate limiting alone doesn't stop
    # catalog pollution across rotated IPs; requiring a real account does
    # (docs/FEATURES.md, TODO.md "Auth 與安全"). Anonymous readers can still
    # explore results via POST /discover, which never writes.
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> Feed:
    try:
        safe_url = await validate_fetch_url(body.feed_url)
    except DiscoveryError as e:
        raise HTTPException(status_code=400, detail=_reader_message(e))
    try:
        parsed = await fetch_and_parse(safe_url)
    except Exception:
        raise HTTPException(status_code=400, detail="無法抓取這個 feed，請確認網址是 RSS／Atom")

    return await asyncio.to_thread(_store_discovered, db, user, safe_url, parsed)


def _store_discovered(db: Client, user: AuthUser, safe_url: str, parsed) -> Feed:
    """All PostgREST work of an import, in one worker thread off the event loop."""
    screened = screen_new_source(db, safe_url, parsed)
    if screened and screened[0] == "comment_feed":
        raise HTTPException(status_code=422, detail="這是留言的 feed，不能匯入")
    if screened:
        # Same items as a source already in the catalog (e.g. /feed vs /rss):
        # subscribe the reader to that source instead of storing a copy.
        existing = Feed(**screened[1])
        db.table("user_feeds").upsert(
            {"user_id": user.id, "feed_id": str(existing.id)},
            on_conflict="user_id,feed_id",
        ).execute()
        return existing

    feed_data = {
        "title": parsed.title,
        "url": safe_url,
        "description": parsed.description,
        "website_url": parsed.website_url,
        "language": resolve_feed_language(parsed),
    }
    row = import_readable_source(db, feed_data)
    if not row:
        raise HTTPException(status_code=404, detail="這個來源目前不開放匯入")
    feed = Feed(**row)
    db.rpc("record_source_fetch", {"p_feed_id": str(feed.id), "p_at": datetime.now(timezone.utc).isoformat(), "p_ok": True}).execute()

    db.table("user_feeds").upsert(
        {"user_id": user.id, "feed_id": str(feed.id)},
        on_conflict="user_id,feed_id",
    ).execute()

    now = datetime.now(timezone.utc).isoformat()
    stored = ingest_articles(
        db, str(feed.id), parsed.articles,
        origin="discover_import", backfill=True, backfill_reason="discover_import",
    )
    # The RPC reports the source's maintained count, which covers old items no
    # longer present in the RSS document; an empty document stores nothing.
    total_articles = stored.total if stored.total is not None else reconcile_article_count(db, str(feed.id))
    db.table("feeds").update(
        {"last_fetched_at": now}
    ).eq("id", str(feed.id)).execute()

    return feed.model_copy(update={
        "article_count": total_articles, "last_fetched_at": datetime.fromisoformat(now),
    })
