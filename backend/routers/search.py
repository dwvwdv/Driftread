from __future__ import annotations

import logging
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from supabase import Client

from auth import AuthUser, get_optional_user
from database import get_client
from models import (
    ArticleSearchResult,
    FeedSearchResult,
    PaginatedArticleSearchResults,
    PaginatedFeedSearchResults,
)
from rate_limit import rate_limit
from rss_parser import _plain_text
from services.search_text import cjk_snippet, cjk_title_terms, websearch_query
from utils import (decode_rank_cursor, encode_rank_cursor, cursor_scope,
                   decode_scoped_cursor, encode_scoped_cursor)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/search", tags=["search"])

_MAX_QUERY_LEN = 200


def _with_cjk_snippet(item, text: str | None, q: str):
    """Replace an unmarked ts_headline snippet with one around the CJK match
    (services/search_text.py::cjk_snippet). A snippet that already marks a
    match, such as an English word in the same query, is kept."""
    item.title_terms = cjk_title_terms(item.title, q)
    if item.snippet and "<b>" in item.snippet:
        return item
    snippet = cjk_snippet(text, q)
    if snippet:
        item.snippet = snippet
    return item


# Both routes below are public and, per query, rank *and* headline every
# matching row (search_articles/search_feeds, migration 020) — real DB work
# a caller fully controls the volume of, the same shape of exposure
# GET /recommendations was missing rate limiting for before it got the same
# rate_limit(...) dependency. Bucketed separately per route so the two
# quotas don't share a budget.
@router.get(
    "/articles",
    response_model=PaginatedArticleSearchResults,
    dependencies=[Depends(rate_limit("search_publications"))],
)
def search_articles(
    q: str = Query(..., min_length=1, max_length=_MAX_QUERY_LEN),
    language: str | None = None,
    subscribed_only: bool = False,
    sort: Literal["relevance", "recent"] = "relevance",
    feed_id: UUID | None = None,
    cursor: str | None = None,
    limit: int = Query(20, ge=1, le=100),
    user: AuthUser | None = Depends(get_optional_user),
    db: Client = Depends(get_client),
) -> PaginatedArticleSearchResults:
    """Article full-text search (TODO.md P2 「全文搜尋」) — title/summary/author/
    content, public endpoint like GET /feeds/{id}/articles: an authenticated
    caller gets their own read/bookmark state resolved per row, an anonymous
    one gets both false rather than the request failing. Kept separate from
    search_feeds below per that item's "Feed 名稱／描述搜尋與文章搜尋分開呈現"."""
    if feed_id is not None:
        # 「在這個來源裡搜尋」: one source, newest first; the scope, language
        # and order options don't apply there.
        return _search_in_feed(q, feed_id, cursor, limit, user, db)
    if subscribed_only and user is None:
        # 「只搜我訂閱的來源」 needs to know whose subscriptions; an anonymous
        # caller has none, so say so instead of returning an empty page.
        raise HTTPException(status_code=401, detail="登入後才能只搜尋訂閱的來源")
    # The flag joins the scope only when set, so cursors handed out for the
    # public search before this option existed stay valid.
    extra = {"subscribed_only": True} if subscribed_only else {}
    # Same for the time order: relevance cursors keep their old scope, and a
    # cursor from one order can't continue the other.
    if sort == "recent":
        extra["sort"] = "recent"
        return _search_recent(q, language, subscribed_only, cursor, limit, user, db, extra)
    scope = cursor_scope(
        "search_publications", q=q, language=language,
        user_id=user.id if user else None, **extra,
    )
    cursor_rank: float | None = None
    cursor_sort_at: str | None = None
    cursor_id: str | None = None
    if cursor:
        try:
            cursor_rank, cursor_sort_at, cursor_id = decode_rank_cursor(decode_scoped_cursor(cursor, scope))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid cursor") from exc

    params = {
        "p_query": websearch_query(q),
        "p_user_id": user.id if user else None,
        "p_language": language,
        "p_cursor_rank": cursor_rank,
        "p_cursor_sort_at": cursor_sort_at,
        "p_cursor_id": cursor_id,
        "p_limit": limit,
    }
    # search_subscribed_publications (migration 20261211110000) is the same
    # search limited to the caller's own subscriptions; p_user_id is required
    # there and is always the authenticated caller.
    function = "search_subscribed_publications" if subscribed_only else "search_publications"
    result = db.rpc(function, params).execute()

    items = [_with_cjk_snippet(ArticleSearchResult(**row), row.get("summary"), q) for row in result.data]
    next_cursor = None
    if len(items) == limit:
        last = items[-1]
        next_cursor = encode_scoped_cursor(encode_rank_cursor(
            last.rank, getattr(last, "timeline_at", None) or last.published_at or last.fetched_at, last.id
        ), scope)
    return PaginatedArticleSearchResults(items=items, next_cursor=next_cursor)


def _search_in_feed(q, feed_id, cursor, limit, user, db) -> PaginatedArticleSearchResults:
    """search_articles limited to one source: search_feed_publications
    (migration 20261222150000), newest timeline_at first, keyset cursor
    (timeline_at, id) bound to the source and the caller."""
    scope = cursor_scope(
        "search_publications", q=q, feed_id=str(feed_id), user_id=user.id if user else None,
    )
    cursor_sort_at: str | None = None
    cursor_id: str | None = None
    if cursor:
        try:
            _, cursor_sort_at, cursor_id = decode_rank_cursor(decode_scoped_cursor(cursor, scope))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid cursor") from exc
    result = db.rpc("search_feed_publications", {
        "p_feed_id": str(feed_id),
        "p_query": websearch_query(q),
        "p_user_id": user.id if user else None,
        "p_cursor_sort_at": cursor_sort_at,
        "p_cursor_id": cursor_id,
        "p_limit": limit,
    }).execute()
    items = [_with_cjk_snippet(ArticleSearchResult(**row), row.get("summary"), q) for row in result.data]
    next_cursor = None
    if len(items) == limit:
        last = items[-1]
        sort_at = getattr(last, "timeline_at", None) or last.published_at or last.fetched_at
        next_cursor = encode_scoped_cursor(encode_rank_cursor(0.0, sort_at, last.id), scope)
    return PaginatedArticleSearchResults(items=items, next_cursor=next_cursor)


def _search_recent(q, language, subscribed_only, cursor, limit, user, db, extra) -> PaginatedArticleSearchResults:
    """「最新」order of search_articles: search_publications_recent (migration
    20261222140000), newest timeline_at first, keyset cursor (timeline_at, id).
    The cursor reuses the rank-cursor encoding with the rank fixed at 0."""
    scope = cursor_scope(
        "search_publications", q=q, language=language,
        user_id=user.id if user else None, **extra,
    )
    cursor_sort_at: str | None = None
    cursor_id: str | None = None
    if cursor:
        try:
            _, cursor_sort_at, cursor_id = decode_rank_cursor(decode_scoped_cursor(cursor, scope))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid cursor") from exc
    result = db.rpc("search_publications_recent", {
        "p_query": websearch_query(q),
        "p_user_id": user.id if user else None,
        "p_language": language,
        "p_subscribed_only": subscribed_only,
        "p_cursor_sort_at": cursor_sort_at,
        "p_cursor_id": cursor_id,
        "p_limit": limit,
    }).execute()
    items = [_with_cjk_snippet(ArticleSearchResult(**row), row.get("summary"), q) for row in result.data]
    next_cursor = None
    if len(items) == limit:
        last = items[-1]
        sort_at = getattr(last, "timeline_at", None) or last.published_at or last.fetched_at
        next_cursor = encode_scoped_cursor(encode_rank_cursor(0.0, sort_at, last.id), scope)
    return PaginatedArticleSearchResults(items=items, next_cursor=next_cursor)


@router.get(
    "/feeds",
    response_model=PaginatedFeedSearchResults,
    dependencies=[Depends(rate_limit("search_feeds"))],
)
def search_feeds(
    q: str = Query(..., min_length=1, max_length=_MAX_QUERY_LEN),
    language: str | None = None,
    cursor: str | None = None,
    limit: int = Query(20, ge=1, le=100),
    db: Client = Depends(get_client),
) -> PaginatedFeedSearchResults:
    """Feed name/description search — public, excludes archived feeds like
    GET /feeds already does. Separate result shape and endpoint from
    search_articles above, not a shared "search everything" response."""
    scope = cursor_scope("search_feeds", q=q, language=language)
    cursor_rank: float | None = None
    cursor_created_at: str | None = None
    cursor_id: str | None = None
    if cursor:
        try:
            cursor_rank, cursor_created_at, cursor_id = decode_rank_cursor(decode_scoped_cursor(cursor, scope))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid cursor") from exc

    result = db.rpc(
        "search_feeds",
        {
            "p_query": websearch_query(q),
            "p_language": language,
            "p_cursor_rank": cursor_rank,
            "p_cursor_created_at": cursor_created_at,
            "p_cursor_id": cursor_id,
            "p_limit": limit,
        },
    ).execute()

    activity = _feed_activity(db, [row["id"] for row in result.data])
    items = [_with_cjk_snippet(FeedSearchResult(**row, **activity.get(str(row["id"]), {})),
                               _plain_text(row.get("description")), q)
             for row in result.data]
    next_cursor = None
    if len(items) == limit:
        last = items[-1]
        next_cursor = encode_scoped_cursor(encode_rank_cursor(last.rank, last.created_at, last.id), scope)
    return PaginatedFeedSearchResults(items=items, next_cursor=next_cursor)


_ACTIVITY_COLUMNS = ("latest_article_at", "last_ok_at", "last_fetch_result")


def _feed_activity(db: Client, feed_ids: list) -> dict[str, dict]:
    """The catalogue's activity fields for one page of source results.

    search_feeds() returns a fixed row type, and changing it would break
    replaying the older migrations that define it (CREATE OR REPLACE cannot
    change a return type), so these come from one bounded lookup instead.
    Best effort: a failure leaves the results without them.
    """
    if not feed_ids:
        return {}
    try:
        rows = (
            db.table("feeds")
            .select("id," + ",".join(_ACTIVITY_COLUMNS))
            .in_("id", [str(i) for i in feed_ids])
            .execute()
        ).data or []
    except Exception:
        logger.warning("Could not load activity for %d source search results", len(feed_ids))
        return {}
    return {str(r["id"]): {c: r.get(c) for c in _ACTIVITY_COLUMNS} for r in rows}
