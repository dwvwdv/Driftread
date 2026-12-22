from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from supabase import Client

from auth import AuthUser, get_current_user
from database import get_client
from models import (
    ArticleSummary,
    BookmarkedArticle,
    BookmarkCreate,
    BookmarkLookup,
    BookmarkMembership,
    BookmarkState,
    DuplicateSubscription,
    FeedFeedback,
    FeedFeedbackCreate,
    FeedUnreadCount,
    MarkAllReadRequest,
    MarkAllReadResult,
    RemoveReadBookmarksResult,
    PaginatedBookmarks,
    PaginatedReads,
    PaginatedStream,
    ReadReceipt,
    StreamArticle,
    SubscribedFeed,
    SubscriptionUpdate,
    UnreadSummary,
    UserPreferences,
    UserPreferencesUpdate,
)
from services.source_visibility import require_readable_source
from utils import (decode_keyset_cursor, encode_keyset_cursor, escape_postgrest_literal,
                   cursor_scope, decode_scoped_cursor, encode_scoped_cursor)

router = APIRouter(prefix="/me", tags=["me"])

# GET /me/bookmarks (the unpaged legacy list) returns at most this many rows.
LEGACY_BOOKMARK_LIMIT = 500


# --- Subscriptions -----------------------------------------------------------

@router.get("/feeds", response_model=list[SubscribedFeed])
def list_subscriptions(
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> list[SubscribedFeed]:
    rows = (
        db.table("user_feeds")
        .select("feed_id, custom_title, muted_at, folder_id, feeds!inner(*)")
        .eq("user_id", user.id)
        .eq("feeds.participation_mode", "normal")
        .execute()
    )
    return [
        SubscribedFeed(
            **row["feeds"],
            custom_title=row.get("custom_title"),
            muted_at=row.get("muted_at"),
            folder_id=row.get("folder_id"),
        )
        for row in rows.data
        if row.get("feeds")
    ]


@router.get("/duplicate-feeds", response_model=list[DuplicateSubscription])
def list_duplicate_subscriptions(
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> list[DuplicateSubscription]:
    """Pairs of the caller's own subscriptions that carry the same posts, so
    「我的訂閱」can point out which one to keep. Only compares the caller's
    subscriptions; see the migration for the overlap rule."""
    result = db.rpc("list_duplicate_subscriptions", {"p_user_id": user.id}).execute()
    pairs = []
    for row in result.data or []:
        larger = max(row["sample"], row["other_sample"])
        kind = "mirror" if row["shared"] * 5 >= larger * 4 else "subset"
        pairs.append(DuplicateSubscription(**row, kind=kind))
    return pairs


@router.post("/feeds/{feed_id}", status_code=204)
def subscribe(
    feed_id: UUID,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> None:
    require_readable_source(db, str(feed_id))
    db.table("user_feeds").upsert(
        {"user_id": user.id, "feed_id": str(feed_id)},
        on_conflict="user_id,feed_id",
    ).execute()


@router.delete("/feeds/{feed_id}", status_code=204)
def unsubscribe(
    feed_id: UUID,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> None:
    db.table("user_feeds").delete().eq("user_id", user.id).eq(
        "feed_id", str(feed_id)
    ).execute()


@router.patch("/feeds/{feed_id}", status_code=204)
def update_subscription(
    feed_id: UUID,
    body: SubscriptionUpdate,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> None:
    """Sets/clears the caller's own display name, mute state and/or folder
    for one of their subscriptions (TODO.md「支援每個來源的使用者自訂名稱」
    「支援來源靜音／暫停」「資料夾」). A folder_id must be one of the caller's
    own folders (404 otherwise; the composite foreign key enforces the same
    in the database), and null moves the subscription back to 未分類.

    Each field is applied only when the request body actually
    included it (`model_fields_set`) — all default to None, so a request
    that only means to toggle one must not silently reset the other back to
    "no custom title" / "unmuted" just because it wasn't repeated. A blank/
    whitespace-only title is normalized to NULL, matching the migration's
    "empty string behaves the same as no custom title" contract."""
    require_readable_source(db, str(feed_id))
    existing = (
        db.table("user_feeds")
        .select("feed_id")
        .eq("user_id", user.id)
        .eq("feed_id", str(feed_id))
        .maybe_single()
        .execute()
    )
    if not existing or not existing.data:
        raise HTTPException(status_code=404, detail="沒有訂閱這個信息源")

    updates: dict[str, str | None] = {}
    if "custom_title" in body.model_fields_set:
        custom_title = body.custom_title.strip() if body.custom_title else None
        updates["custom_title"] = custom_title or None
    if "muted" in body.model_fields_set:
        updates["muted_at"] = datetime.now(timezone.utc).isoformat() if body.muted else None
    if "folder_id" in body.model_fields_set:
        if body.folder_id is not None:
            folder = (
                db.table("user_folders")
                .select("id")
                .eq("user_id", user.id)
                .eq("id", str(body.folder_id))
                .maybe_single()
                .execute()
            )
            if not folder or not folder.data:
                raise HTTPException(status_code=404, detail="找不到這個資料夾")
        updates["folder_id"] = str(body.folder_id) if body.folder_id else None

    if not updates:
        return

    db.table("user_feeds").update(updates, returning="minimal").eq(
        "user_id", user.id
    ).eq("feed_id", str(feed_id)).execute()


# --- Read receipts -----------------------------------------------------------

@router.post("/articles/{article_id}/read", status_code=204)
def mark_read(
    article_id: UUID,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> None:
    db.table("user_article_reads").upsert(
        {"user_id": user.id, "article_id": str(article_id)},
        on_conflict="user_id,article_id",
    ).execute()


def _decode_cursor_or_400(cursor: str, scope: str) -> tuple[str, str]:
    """Shared by /reads and /stream — both are (timestamp, id) keyset pages
    and both want the same "malformed cursor -> 400" behavior rather than a
    decode error leaking through as an unhandled ValueError -> 500."""
    try:
        return decode_keyset_cursor(decode_scoped_cursor(cursor, scope))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid cursor") from exc


@router.get("/reads", response_model=PaginatedReads)
def list_reads(
    cursor: str | None = None,
    limit: int = Query(100, ge=1, le=500),
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> PaginatedReads:
    # Keyset (not offset) pagination: this table only grows with usage, and a
    # heavy reader can accumulate thousands of rows, so a plain unbounded
    # select (the previous behavior) or OFFSET-based paging would both get
    # slower — and offsets can skip/duplicate rows — as it grows. (read_at,
    # article_id) DESC is a stable sort key even when multiple rows share a
    # read_at timestamp (e.g. a bulk "mark all read").
    scope = cursor_scope("reads", user_id=user.id)
    position = _decode_cursor_or_400(cursor, scope) if cursor else None
    query = db.table("user_article_reads").select("article_id, read_at").eq("user_id", user.id)
    if position:
        read_at, article_id = position
        read_at_lit = escape_postgrest_literal(read_at)
        article_id_lit = escape_postgrest_literal(article_id)
        query = query.or_(
            f"read_at.lt.{read_at_lit},"
            f"and(read_at.eq.{read_at_lit},article_id.lt.{article_id_lit})"
        )

    rows = (
        query.order("read_at", desc=True)
        .order("article_id", desc=True)
        .limit(limit)
        .execute()
    )

    items = [ReadReceipt(**row) for row in rows.data]
    next_cursor = (
        encode_scoped_cursor(encode_keyset_cursor(items[-1].read_at, items[-1].article_id), scope)
        if len(items) == limit
        else None
    )
    return PaginatedReads(items=items, next_cursor=next_cursor)


@router.delete("/articles/{article_id}/read", status_code=204)
def mark_unread(
    article_id: UUID,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> None:
    """The unmark counterpart of mark_read — lets a reader undo an accidental
    or premature "read" (including the automatic one article-reader fires on
    open) from the reading stream."""
    db.table("user_article_reads").delete().eq("user_id", user.id).eq(
        "article_id", str(article_id)
    ).execute()


@router.post("/reads/mark-all", response_model=MarkAllReadResult)
def mark_all_read(
    body: MarkAllReadRequest,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> MarkAllReadResult:
    """Two scopes, matching TODO.md's "目前頁面全部標已讀，以及明確範圍的全部標已讀":

    - `article_ids` given: exactly those articles (the "current page" case —
      the frontend already has the page's ids in hand from GET /me/stream, no
      extra round trip to recompute the same set server-side).
    - `article_ids` omitted: an explicit *filtered* scope — optionally one
      feed, optionally articles at-or-before a timestamp, or (both omitted)
      every subscribed article — evaluated server-side via
      mark_reading_stream_read() so marking, say, "this whole feed" as read
      doesn't require shipping every one of its article ids to the client
      first just to hand them back.
    """
    if body.folder_id is not None and body.unfiled:
        raise HTTPException(status_code=422, detail="folder_id and unfiled cannot be combined")
    if body.article_ids is not None:
        if not body.article_ids:
            return MarkAllReadResult(marked=0)
        # Dedupe: a single upsert with the same article_id twice makes
        # Postgres raise "ON CONFLICT DO UPDATE command cannot affect row a
        # second time" (same constraint services/articles.py::upsert_articles
        # already dedupes around for feed ingestion).
        unique_ids = {str(aid) for aid in body.article_ids}
        # The per-source article cap deletes old rows hourly, so a page loaded
        # a while ago can list ids that no longer exist. Mark the rest instead
        # of failing the whole page on one foreign-key violation.
        existing = db.table("articles").select("id").in_("id", sorted(unique_ids)).execute()
        live = {str(row["id"]) for row in (existing.data or [])} & unique_ids
        if not live:
            return MarkAllReadResult(marked=0)
        rows = [{"user_id": user.id, "article_id": aid} for aid in sorted(live)]
        db.table("user_article_reads").upsert(rows, on_conflict="user_id,article_id").execute()
        return MarkAllReadResult(marked=len(rows))

    params = {
        "p_user_id": user.id,
        "p_feed_id": str(body.feed_id) if body.feed_id else None,
        "p_before": body.before.isoformat() if body.before else None,
    }
    if body.folder_id is not None or body.unfiled:
        result = db.rpc(
            "mark_reading_stream_read_by_folder",
            {**params, "p_folder_id": str(body.folder_id) if body.folder_id else None,
             "p_unfiled": body.unfiled},
        ).execute()
    else:
        result = db.rpc("mark_reading_stream_read", params).execute()
    marked = result.data[0]["marked"] if result.data else 0
    return MarkAllReadResult(marked=marked)


# --- Reading stream ------------------------------------------------------


@router.get("/stream", response_model=PaginatedStream)
def list_stream(
    feed_id: UUID | None = None,
    folder_id: UUID | None = None,
    unfiled: bool = False,
    unread_only: bool = False,
    cursor: str | None = None,
    limit: int = Query(30, ge=1, le=100),
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> PaginatedStream:
    """The unified article timeline across every feed the caller is
    subscribed to (TODO.md "我的閱讀流") — sorted by timeline_at
    (source publication time bounded by first discovery), cursor
    (keyset) paginated the same way GET /me/reads is, with `unread_only` and
    `feed_id` filters and each row's read state joined in so the frontend
    doesn't need a second request per page to know what's already read.

    `folder_id` narrows to one of the caller's folders and `unfiled` to
    subscriptions in no folder (未分類); the SQL joins through the caller's
    own user_feeds rows, so someone else's folder id simply matches nothing."""
    if folder_id is not None and unfiled:
        raise HTTPException(status_code=422, detail="folder_id and unfiled cannot be combined")
    scope = cursor_scope(
        "stream",
        user_id=user.id,
        feed_id=str(feed_id) if feed_id else None,
        unread_only=unread_only,
        **({"folder_id": str(folder_id)} if folder_id else {}),
        **({"unfiled": True} if unfiled else {}),
    )
    cursor_sort_at: str | None = None
    cursor_id: str | None = None
    if cursor:
        cursor_sort_at, cursor_id = _decode_cursor_or_400(cursor, scope)

    params = {
        "p_user_id": user.id,
        "p_feed_id": str(feed_id) if feed_id else None,
        "p_unread_only": unread_only,
        "p_cursor_sort_at": cursor_sort_at,
        "p_cursor_id": cursor_id,
        "p_limit": limit,
    }
    if folder_id is not None or unfiled:
        # A separate RPC rather than new parameters on the original one; see
        # migrations/20261211080000_stream_folder_filter.sql for why.
        result = db.rpc(
            "list_reading_publications_by_folder",
            {**params, "p_folder_id": str(folder_id) if folder_id else None, "p_unfiled": unfiled},
        ).execute()
    else:
        result = db.rpc("list_reading_publications", params).execute()

    items = [StreamArticle(**row) for row in result.data]
    next_cursor = None
    if len(items) == limit:
        last = items[-1]
        next_cursor = encode_scoped_cursor(encode_keyset_cursor(
            getattr(last, "timeline_at", None) or last.published_at or last.fetched_at, last.id), scope)
    return PaginatedStream(items=items, next_cursor=next_cursor)


@router.get("/stream/unread-counts", response_model=UnreadSummary)
def stream_unread_counts(
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> UnreadSummary:
    """Total unread plus a per-feed breakdown, for the stream's header and
    per-source filter chips. One RPC call rather than the client summing a
    fully-loaded stream: the stream itself is paginated and deliberately
    never loads everything at once."""
    result = db.rpc("reading_stream_unread_counts", {"p_user_id": user.id}).execute()
    # Each subscription's folder, so the stream can sum unread per folder
    # without another request. A separate query rather than a new RPC
    # column: see migrations/20261211080000_stream_folder_filter.sql.
    folders = (
        db.table("user_feeds").select("feed_id, folder_id").eq("user_id", user.id).execute()
    )
    folder_of = {str(row["feed_id"]): row.get("folder_id") for row in (folders.data or [])}
    feeds = [
        FeedUnreadCount(**{**row, "folder_id": folder_of.get(str(row["feed_id"]))})
        for row in result.data
    ]
    return UnreadSummary(total_unread=sum(f.unread_count for f in feeds), feeds=feeds)


# --- Bookmarks ---------------------------------------------------------------

@router.get("/bookmarks", response_model=list[ArticleSummary])
def list_bookmarks(
    bookmark_type: str = Query("favorite"),
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> list[ArticleSummary]:
    if bookmark_type not in ("favorite", "read_later"):
        raise HTTPException(status_code=400, detail="Invalid bookmark_type")
    # Legacy whole-list endpoint: the current frontend pages through
    # /me/bookmarks/page instead. Kept for an older frontend still cached by
    # the service worker, but bounded to the newest LEGACY_BOOKMARK_LIMIT
    # (the RPC orders newest first) rather than the whole table.
    rows = db.rpc("list_bookmark_publications", {
        "p_user_id": user.id, "p_bookmark_type": bookmark_type,
    }).limit(LEGACY_BOOKMARK_LIMIT).execute()
    return [ArticleSummary(**row) for row in rows.data]



@router.get("/bookmarks/page", response_model=PaginatedBookmarks)
def list_bookmarks_page(
    bookmark_type: str = Query("favorite"),
    cursor: str | None = None,
    limit: int = Query(50, ge=1, le=100),
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> PaginatedBookmarks:
    """Keyset pages of the caller's bookmarks, newest saved first.

    The cursor is the last row's (bookmarked_at, article_id) and is bound to
    the caller and the bookmark type, so it cannot be replayed on the other
    tab or by another account.
    """
    if bookmark_type not in ("favorite", "read_later"):
        raise HTTPException(status_code=400, detail="Invalid bookmark_type")
    scope = cursor_scope("bookmarks", user_id=user.id, bookmark_type=bookmark_type)
    position = _decode_cursor_or_400(cursor, scope) if cursor else None
    params = {"p_user_id": user.id, "p_bookmark_type": bookmark_type, "p_limit": limit}
    if position:
        params["p_cursor_created_at"], params["p_cursor_article_id"] = position
    rows = db.rpc("list_bookmark_publications_page", params).execute().data or []
    # Saved articles come from many sources; name them with one lookup per
    # page (at most 100 ids) rather than changing the RPC's return type,
    # which would need a DROP FUNCTION migration.
    feed_ids = sorted({str(row["feed_id"]) for row in rows})
    titles = {}
    if feed_ids:
        feeds = db.table("feeds").select("id,title").in_("id", feed_ids).execute().data or []
        titles = {str(feed["id"]): feed["title"] for feed in feeds}
    # The caller's own read state for the page, the same one-lookup shape:
    # 稍後讀 is a queue, and a read item there is usually one to clear.
    article_ids = [str(row["id"]) for row in rows]
    read: set[str] = set()
    if article_ids:
        reads = (
            db.table("user_article_reads").select("article_id")
            .eq("user_id", user.id).in_("article_id", article_ids).execute().data or []
        )
        read = {str(r["article_id"]) for r in reads}
    items = [
        BookmarkedArticle(**row, feed_title=titles.get(str(row["feed_id"])), is_read=str(row["id"]) in read)
        for row in rows
    ]
    next_cursor = (
        encode_scoped_cursor(
            encode_keyset_cursor(
                datetime.fromisoformat(str(rows[-1]["bookmarked_at"])), rows[-1]["id"],
            ),
            scope,
        )
        if len(rows) == limit
        else None
    )
    return PaginatedBookmarks(items=items, next_cursor=next_cursor)


@router.post("/bookmarks/lookup", response_model=BookmarkMembership)
def bookmark_lookup(
    body: BookmarkLookup,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> BookmarkMembership:
    """Bookmark membership for the articles one list page shows.

    The reading stream's rows carry no bookmark state (its RPCs keep their
    return contract), so the list asks for it here in one round trip. At most
    200 ids, scoped to the caller; ids that aren't bookmarked, or don't exist,
    simply aren't returned.
    """
    ids = sorted({str(article_id) for article_id in body.article_ids})
    if not ids:
        return BookmarkMembership()
    rows = (
        db.table("user_bookmarks")
        .select("article_id,bookmark_type")
        .eq("user_id", user.id)
        .in_("article_id", ids)
        .execute()
    ).data or []
    # Built through the model, not appended to its lists: append skips
    # validation, so the ids would stay strings in fields typed as UUID.
    return BookmarkMembership(
        favorite=[row["article_id"] for row in rows if row.get("bookmark_type") == "favorite"],
        read_later=[row["article_id"] for row in rows if row.get("bookmark_type") == "read_later"],
    )


@router.get("/articles/{article_id}/bookmarks", response_model=BookmarkState)
def bookmark_state(
    article_id: UUID,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> BookmarkState:
    """The caller's bookmark membership for one article.

    The reader used to fetch both whole bookmark lists to learn two booleans,
    which grows with every saved article and, once a list passes the
    PostgREST row cap, reads an older bookmark as missing. This reads at most
    two rows of the primary key. A missing or deleted article is simply
    "not bookmarked", the same answer the list lookup gave.
    """
    rows = (
        db.table("user_bookmarks")
        .select("bookmark_type")
        .eq("user_id", user.id)
        .eq("article_id", str(article_id))
        .execute()
    )
    types = {row.get("bookmark_type") for row in rows.data or []}
    return BookmarkState(favorite="favorite" in types, read_later="read_later" in types)


@router.post("/bookmarks", status_code=204)
def add_bookmark(
    body: BookmarkCreate,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> None:
    if body.bookmark_type not in ("favorite", "read_later"):
        raise HTTPException(status_code=400, detail="Invalid bookmark_type")
    db.table("user_bookmarks").upsert(
        {
            "user_id": user.id,
            "article_id": str(body.article_id),
            "bookmark_type": body.bookmark_type,
        },
        on_conflict="user_id,article_id,bookmark_type",
    ).execute()


@router.delete("/bookmarks/{article_id}", status_code=204)
def remove_bookmark(
    article_id: UUID,
    bookmark_type: str = Query("favorite"),
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> None:
    db.table("user_bookmarks").delete().eq("user_id", user.id).eq(
        "article_id", str(article_id)
    ).eq("bookmark_type", bookmark_type).execute()


# Rows per PostgREST read (Supabase caps a response at 1000 by default) and ids
# per `in` filter when clearing read bookmarks.
_BOOKMARK_SCAN_PAGE = 1000
_BOOKMARK_ID_CHUNK = 200


@router.post("/bookmarks/remove-read", response_model=RemoveReadBookmarksResult)
def remove_read_bookmarks(
    bookmark_type: str = Query("read_later"),
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> RemoveReadBookmarksResult:
    """「移出已讀的」: removes the caller's bookmarks of one kind whose
    article the caller has read — 稍後讀 is a queue, and read items are the
    ones done with. Every read and delete carries the caller's user_id.

    Not atomic as a whole: an article read while this runs may stay, which
    the next press clears. The scan pages through the caller's bookmarks so
    a long list is not cut at PostgREST's row limit."""
    if bookmark_type not in ("favorite", "read_later"):
        raise HTTPException(status_code=400, detail="Invalid bookmark_type")
    ids: list[str] = []
    offset = 0
    while True:
        rows = (
            db.table("user_bookmarks").select("article_id")
            .eq("user_id", user.id).eq("bookmark_type", bookmark_type)
            .order("article_id").range(offset, offset + _BOOKMARK_SCAN_PAGE - 1)
            .execute().data or []
        )
        ids.extend(str(row["article_id"]) for row in rows)
        if len(rows) < _BOOKMARK_SCAN_PAGE:
            break
        offset += _BOOKMARK_SCAN_PAGE
    removed = 0
    for start in range(0, len(ids), _BOOKMARK_ID_CHUNK):
        chunk = ids[start:start + _BOOKMARK_ID_CHUNK]
        reads = (
            db.table("user_article_reads").select("article_id")
            .eq("user_id", user.id).in_("article_id", chunk).execute().data or []
        )
        read_ids = sorted({str(row["article_id"]) for row in reads})
        if not read_ids:
            continue
        db.table("user_bookmarks").delete().eq("user_id", user.id).eq(
            "bookmark_type", bookmark_type
        ).in_("article_id", read_ids).execute()
        removed += len(read_ids)
    return RemoveReadBookmarksResult(removed=removed)


# --- Recommendation feedback --------------------------------------------------
#
# Persists 猜你喜歡's 喜歡／不喜歡／跳過 server-side (TODO.md 推薦回饋持久化), so it
# survives across devices instead of living only in the caller's
# localStorage (RecommendationService). One row per (user, feed): a later
# feedback_type for the same feed replaces the earlier one — this is "the
# caller's current stance on this feed", not an append-only event log, same
# modeling choice as user_feeds/user_preferences. routers/recommendations.py
# reads this table directly for a signed-in caller rather than trusting the
# liked/disliked query params alone.

@router.get("/feed-feedback", response_model=list[FeedFeedback])
def list_feed_feedback(
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> list[FeedFeedback]:
    rows = (
        db.table("user_feed_feedback")
        .select("feed_id, feedback_type, created_at, feeds!inner(participation_mode)")
        .eq("user_id", user.id)
        .eq("feeds.participation_mode", "normal")
        .execute()
    )
    return [FeedFeedback(**row) for row in rows.data if (row.get("feeds") or {}).get("participation_mode", "normal") == "normal"]


@router.put("/feed-feedback/{feed_id}", status_code=204)
def set_feed_feedback(
    feed_id: UUID,
    body: FeedFeedbackCreate,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> None:
    require_readable_source(db, str(feed_id))
    db.table("user_feed_feedback").upsert(
        {
            "user_id": user.id,
            "feed_id": str(feed_id),
            "feedback_type": body.feedback_type,
            "created_at": datetime.now(timezone.utc).isoformat(),
        },
        on_conflict="user_id,feed_id",
    ).execute()


@router.delete("/feed-feedback/{feed_id}", status_code=204)
def clear_feed_feedback(
    feed_id: UUID,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> None:
    db.table("user_feed_feedback").delete().eq("user_id", user.id).eq(
        "feed_id", str(feed_id)
    ).execute()


# --- Preferences -------------------------------------------------------------

@router.get("/preferences", response_model=UserPreferences)
def get_preferences(
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> UserPreferences:
    rows = (
        db.table("user_preferences").select("*").eq("user_id", user.id).execute()
    )
    if not rows.data:
        return UserPreferences()
    row = rows.data[0]
    return UserPreferences(
        preferred_categories=row.get("preferred_categories") or [],
        preferred_languages=row.get("preferred_languages") or [],
    )


@router.put("/preferences", response_model=UserPreferences)
def update_preferences(
    prefs: UserPreferencesUpdate,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> UserPreferences:
    db.table("user_preferences").upsert(
        {
            "user_id": user.id,
            "preferred_categories": prefs.preferred_categories,
            "preferred_languages": prefs.preferred_languages,
        },
        on_conflict="user_id",
    ).execute()
    return UserPreferences(**prefs.model_dump())
