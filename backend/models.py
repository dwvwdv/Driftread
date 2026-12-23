from __future__ import annotations
from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator


ParticipationMode = Literal["normal", "signal_only", "private"]
FulltextPolicy = Literal["rss", "summary_only"]


class SourceMetadata(BaseModel):
    first_party: bool = False
    participation_mode: ParticipationMode = "normal"
    signal_group: str | None = Field(default=None, max_length=100)
    fulltext_policy: FulltextPolicy = "rss"

    @field_validator("signal_group")
    @classmethod
    def normalize_signal_group(cls, value: str | None) -> str | None:
        return value.strip().casefold() or None if value is not None else None


class SourceMetadataUpdate(BaseModel):
    # Descriptive fields an admin corrects by hand: a mislabeled language, a
    # category typed differently from the rest of the catalogue. Refreshes only
    # fill these when empty, so an edit stays. Cleaned in the router like other
    # stored text.
    title: str | None = Field(default=None, max_length=500)
    category: str | None = Field(default=None, max_length=100)
    tags: list[Annotated[str, StringConstraints(max_length=100)]] | None = Field(default=None, max_length=30)
    language: str | None = Field(default=None, max_length=20)
    first_party: bool | None = None
    participation_mode: ParticipationMode | None = None
    signal_group: str | None = Field(default=None, max_length=100)
    fulltext_policy: FulltextPolicy | None = None
    # Explicit null clears the override and falls back to the article.cap setting.
    article_cap: int | None = Field(default=None, ge=100, le=100000)

    @field_validator("title", "tags", "first_party", "participation_mode", "fulltext_policy")
    @classmethod
    def reject_explicit_null(cls, value):
        if value is None:
            raise ValueError("This field cannot be null")
        return value

    _normalize_group = field_validator("signal_group")(SourceMetadata.normalize_signal_group.__func__)


class Feed(SourceMetadata):
    id: UUID
    title: str
    url: str
    description: str | None = None
    website_url: str | None = None
    language: str | None = None
    category: str | None = None
    tags: list[str] = []
    article_count: int = 0
    # When the newest stored article landed (migration 20261223100000);
    # None before that migration or for a source with no articles yet.
    latest_article_at: datetime | None = None
    last_fetched_at: datetime | None = None
    last_fetch_at: datetime | None = None
    last_ok_at: datetime | None = None
    last_fetch_result: dict[str, Any] | None = None
    admitted_at: datetime | None = None
    archived_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    # Scheduling / conditional-GET state (migration 005). Optional so rows read
    # before the migration lands still deserialize.
    fetch_interval_minutes: int | None = None
    next_fetch_at: datetime | None = None
    etag: str | None = None
    last_modified: str | None = None


class SubscribedFeed(Feed):
    # Per-(user, feed) display name (migration 021), not part of the feed
    # itself — GET /me/feeds is the only place this is attached to a Feed.
    custom_title: str | None = None
    # Per-(user, feed) mute state (migration 022): NULL/None means active,
    # a timestamp means the caller muted it, same non-boolean-timestamp
    # convention as Feed.archived_at.
    muted_at: datetime | None = None
    # The caller's own folder for this subscription (migration
    # 20261211010000); None means 未分類.
    folder_id: UUID | None = None


class DuplicateSubscription(BaseModel):
    """Two of the caller's own subscriptions whose recent posts overlap
    (migration 20261211090000). ``sample`` / ``other_sample`` are how many
    distinct recent URLs each side was compared on; ``kind`` is ``mirror``
    when the overlap covers most of both, ``subset`` when it only covers the
    smaller side (a category feed inside its main feed)."""
    feed_id: UUID
    other_feed_id: UUID
    shared: int
    sample: int
    other_sample: int
    kind: Literal["mirror", "subset"]


class SubscriptionUpdate(BaseModel):
    # Both fields are independently optional and only applied when actually
    # present in the request body (see update_subscription's use of
    # model_fields_set) — a request that only means to toggle mute must not
    # also clear custom_title just because this field defaults to None.
    custom_title: str | None = Field(default=None, max_length=200)
    muted: bool | None = None
    # Same model_fields_set rule: an explicit null moves the subscription
    # back to 未分類, an absent field leaves its folder alone.
    folder_id: UUID | None = None


class UserFolder(BaseModel):
    id: UUID
    name: str
    position: int
    created_at: datetime | None = None


class UserFolderCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class UserFolderUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class MuteKeyword(BaseModel):
    id: UUID
    keyword: str
    created_at: datetime | None = None


class MuteKeywordCreate(BaseModel):
    keyword: str = Field(min_length=1, max_length=100)


class UserFolderOrder(BaseModel):
    # The caller's complete folder list in the new order; a partial or
    # foreign list is rejected rather than half-applied.
    folder_ids: list[UUID] = Field(max_length=100)


class FeedCreate(SourceMetadata):
    title: str
    url: str
    description: str | None = None
    website_url: str | None = None
    language: str | None = None
    category: str | None = None
    tags: list[str] = []

    @field_validator("tags")
    @classmethod
    def clean_tags(cls, value: list[str]) -> list[str]:
        # Same cleaning as an approved discovery candidate's tags.
        from services.discovery_candidates import normalize_tags

        return normalize_tags(value)


class FeedUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    website_url: str | None = None
    language: str | None = None
    category: str | None = None
    tags: list[str] | None = None


class Article(BaseModel):
    id: UUID
    feed_id: UUID
    title: str
    url: str
    summary: str | None = None
    content: str | None = None
    author: str | None = None
    published_at: datetime | None = None
    fetched_at: datetime
    content_compacted_at: datetime | None = None
    # The source's name for the reader's header; the publication projection
    # already selects it, the response used to drop it.
    feed_title: str | None = None
    fulltext_allowed: bool = True
    discovered_at: datetime | None = None
    timeline_at: datetime | None = None
    backfill: bool = False
    backfill_reason: str | None = None
    current_revision_id: UUID | None = None


class ArticleSummary(BaseModel):
    id: UUID
    feed_id: UUID
    title: str
    url: str
    summary: str | None = None
    author: str | None = None
    published_at: datetime | None = None
    discovered_at: datetime | None = None
    timeline_at: datetime | None = None
    backfill: bool = False
    backfill_reason: str | None = None
    current_revision_id: UUID | None = None


class BookmarkedArticle(ArticleSummary):
    # The source's name for the saved list; None when the source row is gone.
    feed_title: str | None = None
    # Whether the caller has read it (their own user_article_reads row).
    is_read: bool = False


class PaginatedBookmarks(BaseModel):
    """GET /me/bookmarks/page: newest bookmark first, keyset paged."""
    items: list[BookmarkedArticle]
    next_cursor: str | None = None


class FeedWithArticles(Feed):
    articles: list[ArticleSummary] = []


class ImportFeedsRequest(BaseModel):
    feeds: list[FeedCreate]


class RecommendedFeed(BaseModel):
    """One row of GET /recommendations — a Feed plus a short, human-readable
    reason for why it was picked (TODO.md 推薦回饋持久化 "顯示推薦理由"), e.g.
    "因為你訂閱了 Python、資安". `None` when nothing about the caller's signals
    actually drove the pick — the anonymous, no-signal "unfiltered" sampling
    path, or a filler row pulled in only to top up `limit`."""

    feed: Feed
    reason: str | None = None


class PaginatedFeeds(BaseModel):
    items: list[Feed]
    total: int
    page: int
    page_size: int


class AdminFeed(Feed):
    # Existing failure details are management-only; public diagnostics contain
    # safe outcome codes and counts, never arbitrary exception strings.
    last_failure_reason: str | None = None
    # Per-source override of the article.cap setting; None uses the default.
    article_cap: int | None = None


class PaginatedAdminFeeds(PaginatedFeeds):
    items: list[AdminFeed]


class FeedArticle(ArticleSummary):
    """One row of GET /feeds/{feed_id}/articles — an ArticleSummary plus this
    caller's read/bookmark state (false for both when the caller is
    anonymous), as returned by the `list_feed_articles` DB function
    (migration 016)."""
    fetched_at: datetime
    is_read: bool = False
    is_bookmarked: bool = False


class PaginatedFeedArticles(BaseModel):
    items: list[FeedArticle]
    next_cursor: str | None = None


class ArticleSearchResult(ArticleSummary):
    """One row of GET /search/articles — an ArticleSummary plus which feed it
    came from, a highlighted match snippet, this caller's read/bookmark state
    (false for both when anonymous) and its relevance rank, as returned by
    the `search_articles` DB function (migration 020)."""
    feed_title: str
    snippet: str | None = None
    fetched_at: datetime
    is_read: bool = False
    is_bookmarked: bool = False
    rank: float
    # The words in `title` that matched, as written there (a Traditional query
    # finds Simplified titles); the frontend marks them.
    title_terms: list[str] = []


class PaginatedArticleSearchResults(BaseModel):
    items: list[ArticleSearchResult]
    next_cursor: str | None = None


class FeedSearchResult(BaseModel):
    """One row of GET /search/feeds — matched on name/description, kept
    separate from article search results (TODO.md 全文搜尋 "Feed 名稱／描述搜尋與
    文章搜尋分開呈現"), as returned by the `search_feeds` DB function
    (migration 020)."""
    id: UUID
    title: str
    url: str
    description: str | None = None
    snippet: str | None = None
    website_url: str | None = None
    language: str | None = None
    category: str | None = None
    tags: list[str] = []
    article_count: int = 0
    created_at: datetime
    rank: float
    # Activity, as in the catalogue (migration 20261223110000); None from an
    # older search function.
    latest_article_at: datetime | None = None
    last_ok_at: datetime | None = None
    last_fetch_result: dict[str, Any] | None = None
    # As on ArticleSearchResult.
    title_terms: list[str] = []


class PaginatedFeedSearchResults(BaseModel):
    items: list[FeedSearchResult]
    next_cursor: str | None = None


class ReadReceipt(BaseModel):
    article_id: UUID
    read_at: datetime


class PaginatedReads(BaseModel):
    items: list[ReadReceipt]
    next_cursor: str | None = None


class StreamArticle(BaseModel):
    """One row of GET /me/stream — an ArticleSummary plus which feed it came
    from and this caller's read state, as returned by the
    `list_reading_stream` DB function (migration 015)."""
    id: UUID
    feed_id: UUID
    feed_title: str
    title: str
    url: str
    summary: str | None = None
    author: str | None = None
    published_at: datetime | None = None
    fetched_at: datetime
    is_read: bool
    read_at: datetime | None = None
    discovered_at: datetime | None = None
    timeline_at: datetime | None = None
    backfill: bool = False
    backfill_reason: str | None = None
    current_revision_id: UUID | None = None


    why: str | None = None
    heat: float | None = None
    participant_count: int | None = None
    group_key: str | None = None


class PaginatedStream(BaseModel):
    items: list[StreamArticle]
    next_cursor: str | None = None
    snapshot_at: datetime | None = None
    complete: bool | None = None
    behind_participant_count: int | None = None
    candidate_limit: int | None = None
    snapshot_id: UUID | None = None
    repaired_at: datetime | None = None
    preference_basis: str | None = None


class FeedUnreadCount(BaseModel):
    feed_id: UUID
    feed_title: str
    unread_count: int
    # The caller's own folder for this subscription; None means 未分類.
    folder_id: UUID | None = None


class UnreadSummary(BaseModel):
    total_unread: int
    feeds: list[FeedUnreadCount] = []


class MarkAllReadRequest(BaseModel):
    """See routers/me.py::mark_all_read for how the two scopes are chosen.

    `article_ids` caps at 500 — generous headroom over GET /me/stream's own
    page-size cap of 100 (the "current page" case), while still bounding a
    single request's upsert batch.
    """
    article_ids: list[UUID] | None = Field(default=None, max_length=500)
    feed_id: UUID | None = None
    before: datetime | None = None
    # One of the caller's folders, or `unfiled` for 未分類; the two are
    # mutually exclusive (routers/me.py rejects both at once).
    folder_id: UUID | None = None
    unfiled: bool = False


class MarkAllReadResult(BaseModel):
    marked: int


class RemoveReadBookmarksResult(BaseModel):
    """POST /me/bookmarks/remove-read: how many bookmarks were removed."""
    removed: int


class BookmarkCreate(BaseModel):
    article_id: UUID
    bookmark_type: str  # 'favorite' | 'read_later'


class BookmarkLookup(BaseModel):
    """POST /me/bookmarks/lookup: the ids one list page shows (at most 200)."""
    article_ids: list[UUID] = Field(default_factory=list, max_length=200)


class BookmarkMembership(BaseModel):
    """Which of the looked-up ids the caller has in each bookmark type."""
    favorite: list[UUID] = []
    read_later: list[UUID] = []


class BookmarkState(BaseModel):
    """Which of the caller's own bookmark types hold one article."""
    favorite: bool = False
    read_later: bool = False


class Bookmark(BaseModel):
    article_id: UUID
    bookmark_type: str
    created_at: datetime


class FeedFeedback(BaseModel):
    feed_id: UUID
    feedback_type: Literal["liked", "disliked", "skipped"]
    created_at: datetime


class FeedFeedbackCreate(BaseModel):
    feedback_type: Literal["liked", "disliked", "skipped"]


class UserPreferences(BaseModel):
    """Response shape — unconstrained so rows saved before the 50-item cap
    (see UserPreferencesUpdate) don't turn GET /me/preferences into a 500."""
    preferred_categories: list[str] = []
    preferred_languages: list[str] = []


class UserPreferencesUpdate(BaseModel):
    preferred_categories: list[str] = Field(default=[], max_length=50)
    preferred_languages: list[str] = Field(default=[], max_length=50)


class DiscoverRequest(BaseModel):
    url: str = Field(max_length=2048)


class DiscoveredFeed(BaseModel):
    feed_url: str
    title: str | None = None
    website_url: str | None = None
    # Newest item titles seen while validating the feed (at most 3).
    sample_titles: list[str] = []
    already_exists: bool = False
    existing_feed_id: UUID | None = None


class DiscoverResponse(BaseModel):
    source_url: str
    candidates: list[DiscoveredFeed]


class DiscoverImportRequest(BaseModel):
    feed_url: str = Field(max_length=2048)


class OpmlImportResult(BaseModel):
    imported: int
    subscribed: int
    failed: list[str] = []


class RefreshDueSummary(BaseModel):
    """Outcome counts for one pass over the due queue."""
    processed: int
    updated: int
    not_modified: int
    failed: int
    archived: int
    new_articles: int


class FeedRefreshResult(BaseModel):
    """Response for a single manual feed refresh.

    `inserted` keeps its original rows-touched meaning — the browser
    extension and any external scripts already read this field name.
    """
    inserted: int
    feed_id: UUID
    status: Literal["updated", "not_modified", "failed"]
    new_articles: int
    total_articles: int | None = None


class FeedHealthSummary(BaseModel):
    id: UUID
    title: str
    url: str
    health_score: int
    consecutive_failures: int
    last_failure_at: datetime | None = None
    last_failure_reason: str | None = None
    last_fetched_at: datetime | None = None


# ── Autonomous discovery (migration 006) ─────────────────────────────────────
# Note the response model for a discovered feed is FeedCandidate, not
# DiscoveryCandidate: that name is already the dataclass in
# services/feed_discovery.py, and services/discovery_probe.py imports both.

_Url = Annotated[str, StringConstraints(max_length=2048)]


class DiscoveryTarget(BaseModel):
    """One host (or feed URL) in the crawl frontier."""
    id: UUID
    url: str
    host: str
    source: str
    source_feed_id: UUID | None = None
    referring_feed_count: int = 0
    status: str
    attempts: int = 0
    feeds_found: int = 0
    next_probe_at: datetime | None = None
    last_probe_at: datetime | None = None
    last_failure_reason: str | None = None
    created_at: datetime
    updated_at: datetime


class PaginatedDiscoveryTargets(BaseModel):
    items: list[DiscoveryTarget]
    total: int
    page: int
    page_size: int


class FeedCandidate(BaseModel):
    """A feed URL the probe fetched and parsed, awaiting review."""
    id: UUID
    target_id: UUID | None = None
    feed_url: str
    title: str | None = None
    website_url: str | None = None
    source_host: str | None = None
    referring_feed_count: int = 0
    status: str
    feed_id: UUID | None = None
    review_note: str | None = None
    discovered_at: datetime
    last_seen_at: datetime | None = None
    reviewed_at: datetime | None = None
    # Newest item titles from the probe (migration 20261223120000).
    sample_titles: list[str] = []


class PaginatedFeedCandidates(BaseModel):
    items: list[FeedCandidate]
    total: int
    page: int
    page_size: int


class RecentFeedAdmission(BaseModel):
    feed_id: UUID
    title: str
    feed_url: str
    website_url: str | None = None
    admitted_at: datetime
    method: Literal["ai_auto", "human_agree", "human_disagree", "manual", "referrer_auto", "unknown"]
    engine: Literal["external_agent", "jev"] | None = None
    candidate_id: UUID | None = None
    review_id: UUID | None = None


class RecentFeedAdmissions(BaseModel):
    items: list[RecentFeedAdmission]
    limit: int


class DiscoverySource(BaseModel):
    id: UUID
    url: str
    kind: str
    label: str | None = None
    enabled: bool = True
    interval_hours: int = 168
    next_harvest_at: datetime | None = None
    last_harvested_at: datetime | None = None
    attempts: int = 0
    last_failure_reason: str | None = None
    targets_created: int = 0
    created_at: datetime
    updated_at: datetime


class SeedTargetsRequest(BaseModel):
    # 500 URLs at 2048 chars is ~1 MiB, comfortably under main.py's 6 MiB body cap.
    urls: list[_Url] = Field(min_length=1, max_length=500)


class SeedTargetsResult(BaseModel):
    accepted: int
    requeued: int
    skipped: int
    # Per-URL failures are reported rather than failing the whole batch, the same
    # shape routers/opml.py::import_opml uses for its `failed` list.
    rejected: list[str] = []


class DiscoverySourceInput(BaseModel):
    url: _Url
    kind: str = Field(default="links_page", pattern="^(links_page|opml)$")
    label: str | None = Field(default=None, max_length=200)


class AddSourcesRequest(BaseModel):
    items: list[DiscoverySourceInput] = Field(min_length=1, max_length=100)


class UpdateSourceRequest(BaseModel):
    enabled: bool | None = None
    interval_hours: int | None = Field(default=None, ge=1, le=8760)


class ApproveCandidateRequest(BaseModel):
    category: str | None = Field(default=None, max_length=100)
    tags: list[Annotated[str, StringConstraints(max_length=50)]] = Field(
        default=[], max_length=20
    )


class HoldCandidateRequest(BaseModel):
    note: str | None = Field(default=None, max_length=500)


class RejectCandidateRequest(BaseModel):
    note: str | None = Field(default=None, max_length=500)
    # Also mark the parent target rejected, so the host never re-enters the
    # frontier from any source.
    block_host: bool = False


class HarvestSummary(BaseModel):
    processed: int = 0
    articles_scanned: int = 0
    anchors_seen: int = 0
    hosts_kept: int = 0
    targets_created: int = 0
    referrers_recorded: int = 0
    failed: int = 0


class DirectorySummary(BaseModel):
    processed: int = 0
    targets_created: int = 0
    feed_targets_created: int = 0
    failed: int = 0


class ProbeSummary(BaseModel):
    processed: int = 0
    found: int = 0
    # `none_found`, not `none` — reads far better than `none` next to `found`.
    none_found: int = 0
    blocked: int = 0
    failed: int = 0
    exhausted: int = 0
    candidates_new: int = 0


class DiscoveryCycleSummary(BaseModel):
    paused: bool = False
    directory: DirectorySummary
    harvest: HarvestSummary
    probe: ProbeSummary
    auto_promoted: int = 0
    imported: int = 0
    backlog_paused: bool = False


class DiscoveryStats(BaseModel):
    targets_pending: int = 0
    targets_done: int = 0
    targets_blocked: int = 0
    targets_exhausted: int = 0
    targets_rejected: int = 0
    candidates_pending: int = 0
    candidates_held: int = 0
    candidates_approved: int = 0
    candidates_rejected: int = 0
    candidates_imported: int = 0
    sources_enabled: int = 0


class CategoryRename(BaseModel):
    """POST /admin/feeds/categories/rename and /admin/feeds/tags/rename.
    `from` is a Python keyword, so the field is `from_` with the JSON name `from`."""
    model_config = ConfigDict(populate_by_name=True)

    from_: str = Field(alias="from", min_length=1, max_length=100)
    to: str = Field(default="", max_length=100)

