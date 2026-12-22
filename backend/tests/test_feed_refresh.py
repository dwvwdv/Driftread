from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from unittest.mock import patch
from uuid import uuid4

import pytest

from rss_parser import ConditionalFetch, ParsedArticle, ParsedFeed
from services import feed_refresh
from services.articles import IngestResult
from services.feed_refresh import (
    AUTO_ARCHIVE_FAILURE_THRESHOLD,
    next_interval,
    refresh_due,
    refresh_one,
    select_due_feeds,
    summarize,
)


# ---------------------------------------------------------------- fake supabase

class _FakeQuery:
    """Records the filter chain so tests can assert on the composed query, and
    returns a canned result. Mirrors the subset of postgrest-py the service uses.
    """

    def __init__(self, table: "_FakeTable", op_log: list):
        self._table = table
        self._log = op_log

    def _record(self, name, *args):
        self._log.append((name, args))
        return self

    select = lambda self, *a, **k: self._record("select", *a, *sorted(k.items()))  # noqa: E731
    eq = lambda self, *a: self._record("eq", *a)  # noqa: E731
    is_ = lambda self, *a: self._record("is_", *a)  # noqa: E731
    lte = lambda self, *a: self._record("lte", *a)  # noqa: E731
    order = lambda self, *a, **k: self._record("order", *a)  # noqa: E731
    limit = lambda self, *a: self._record("limit", *a)  # noqa: E731
    update = lambda self, *a, **k: self._record("update", *a, *sorted(k.items()))  # noqa: E731
    upsert = lambda self, *a, **k: self._record("upsert", *a)  # noqa: E731

    def execute(self):
        return self._table.result


class _FakeResult:
    def __init__(self, data=None, count=None):
        self.data = data if data is not None else []
        self.count = count


class _FakeTable:
    def __init__(self, result):
        self.result = result
        self.ops: list = []

    def query(self):
        return _FakeQuery(self, self.ops)


class _FakeDB:
    """Routes .table(name) to a per-table fake, recording every chain."""

    def __init__(self, feeds_result=None, articles_counts=None, upsert_result=None):
        self.feeds = _FakeTable(feeds_result or _FakeResult([]))
        self._articles_counts = list(articles_counts or [])
        self._upsert_result = upsert_result or _FakeResult([])
        self.articles_ops: list = []
        self.feed_updates: list[dict] = []
        self.source_fetch_calls: list[dict] = []
        self.count_calls: list[dict] = []
        self.subscribers = 0
        self.storage_bytes = 0

    def rpc(self, name, args):
        if name == "reconcile_feed_article_count":
            self.count_calls.append(args)
            value = self._articles_counts.pop(0) if self._articles_counts else 0
            result = _FakeResult()
            result.data = value
            return _FakeTable(result).query()
        if name == "find_mirror_sources":
            return _FakeTable(_FakeResult()).query()
        if name == "schema_storage_bytes":
            result = _FakeResult()
            result.data = self.storage_bytes
            return _FakeTable(result).query()
        if name == "begin_feed_refresh":
            self.source_fetch_calls.append({"p_ok": False, "p_at": args["p_at"]})
            self.feed_updates.append({"last_fetch_result": args["p_diagnostics"]})
            return _FakeTable(_FakeResult()).query()
        assert name == "finish_feed_refresh", name
        if args["p_ok"]:
            self.source_fetch_calls.append({"p_ok": True, "p_at": args["p_at"]})
        self.feed_updates.append(args["p_changes"])
        return _FakeTable(_FakeResult()).query()

    def table(self, name):
        if name == "feeds":
            return _FeedsProxy(self)
        if name == "articles":
            return _ArticlesProxy(self)
        if name == "user_feeds":
            return _FakeTable(_FakeResult(count=self.subscribers)).query()
        raise AssertionError(f"unexpected table {name}")


class _FeedsProxy(_FakeQuery):
    def __init__(self, db):
        super().__init__(db.feeds, db.feeds.ops)
        self._db = db

    def update(self, payload, returning=None):
        self._db.feed_updates.append(payload)
        return self._record("update", payload)


class _ArticlesProxy:
    def __init__(self, db):
        self._db = db
        self._is_count = False
        self._rows = None

    def select(self, *args, **kwargs):
        self._is_count = kwargs.get("head") is True
        self._db.articles_ops.append(("select", args, kwargs))
        return self

    def eq(self, *args):
        self._db.articles_ops.append(("eq", args))
        return self

    def upsert(self, rows, **kwargs):
        self._rows = rows
        self._db.articles_ops.append(("upsert", len(rows), kwargs))
        return self

    def execute(self):
        if self._is_count:
            counts = self._db._articles_counts
            value = counts.pop(0) if counts else 0
            return _FakeResult(count=value)
        return self._db._upsert_result


def _ingested(db: "_FakeDB", touched: int = 0):
    """Stand-in for ingest_articles: [before, after] counts become the RPC's
    inserted/total report, exactly as the database trigger maintains them."""
    def ingest(*args, **kwargs):
        counts = db._articles_counts
        before = counts.pop(0) if counts else 0
        after = counts.pop(0) if counts else before
        return IngestResult(touched=touched, inserted=max(0, after - before), total=after)
    return ingest


def _feed_row(**overrides) -> dict:
    row = {
        "id": str(uuid4()),
        "url": "https://example.com/feed.xml",
        "consecutive_failures": 0,
        "fetch_interval_minutes": 60,
        "etag": None,
        "last_modified": None,
    }
    row.update(overrides)
    return row


def _parsed(n: int) -> ParsedFeed:
    return ParsedFeed(
        title="Feed",
        url="https://example.com",
        articles=[
            ParsedArticle(title=f"A{i}", url=f"https://example.com/{i}") for i in range(n)
        ],
    )


# ------------------------------------------------------------- next_interval

@pytest.mark.parametrize(
    "current,outcome,expected",
    [
        (60, "new", 30),          # halves toward the floor
        (30, "new", 15),
        (15, "new", 15),          # already at the floor, stays
        (20, "new", 15),          # 20//2 = 10 -> clamped up to the floor
        (60, "unchanged", 120),   # doubles
        (60, "failed", 120),
        (720, "unchanged", 1440),
        (1440, "unchanged", 1440),  # already at the ceiling, stays
        (1000, "failed", 1440),     # 2000 -> clamped down to the ceiling
        (5, "unchanged", 30),       # below floor: max(current, floor) * 2
    ],
)
def test_next_interval(current, outcome, expected):
    assert next_interval(current, outcome) == expected


def test_next_interval_respects_env_bounds(monkeypatch):
    monkeypatch.setenv("FEED_REFRESH_MIN_INTERVAL_MINUTES", "5")
    monkeypatch.setenv("FEED_REFRESH_MAX_INTERVAL_MINUTES", "60")
    assert next_interval(20, "new") == 10
    assert next_interval(40, "unchanged") == 60


def test_next_interval_handles_zero_and_none_current():
    # A row written before migration 005 can carry 0/NULL; must not divide to 0
    # or schedule a tight loop.
    assert next_interval(0, "new") >= 15
    assert next_interval(None, "unchanged") >= 15


def test_next_interval_survives_inverted_bounds(monkeypatch):
    monkeypatch.setenv("FEED_REFRESH_MIN_INTERVAL_MINUTES", "100")
    monkeypatch.setenv("FEED_REFRESH_MAX_INTERVAL_MINUTES", "10")
    assert next_interval(60, "new") == 100


def test_env_int_falls_back_on_garbage(monkeypatch):
    monkeypatch.setenv("FEED_REFRESH_BATCH_SIZE", "not-a-number")
    assert feed_refresh.batch_size() == 50
    monkeypatch.setenv("FEED_REFRESH_CONCURRENCY", "0")
    assert feed_refresh.concurrency() == 10


# ----------------------------------------------------------- select_due_feeds

def test_select_due_feeds_filters_archived_and_orders_by_due():
    rows = [_feed_row(), _feed_row()]
    db = _FakeDB(feeds_result=_FakeResult(rows))

    result = select_due_feeds(db, limit=25)

    assert result == rows
    ops = dict((name, args) for name, args in db.feeds.ops)
    assert ops["is_"] == ("archived_at", "null")
    assert ops["order"] == ("next_fetch_at",)
    assert ops["limit"] == (25,)
    # The due bound is compared against next_fetch_at, not last_fetched_at.
    assert ops["lte"][0] == "next_fetch_at"


def test_select_due_feeds_handles_empty_data():
    db = _FakeDB(feeds_result=_FakeResult(None))
    assert select_due_feeds(db, limit=10) == []


# --------------------------------------------------------------- refresh_one

@pytest.mark.asyncio
async def test_refresh_one_not_modified_skips_articles():
    db = _FakeDB()
    feed = _feed_row(etag='W/"abc"', fetch_interval_minutes=60)

    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch(
            "services.feed_refresh.fetch_and_parse_conditional",
            return_value=ConditionalFetch(not_modified=True, etag='W/"abc"'),
        ),
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db)) as upsert,
    ):
        result = await refresh_one(db, feed)

    assert result.status == "not_modified"
    upsert.assert_not_called()
    assert db.articles_ops == []
    assert db.count_calls == []  # the triggers maintain article_count; no count(*)

    update = db.feed_updates[-1]
    assert update["consecutive_failures"] == 0
    assert update["health_score"] == 100
    assert "article_count" not in update       # untouched
    assert update["fetch_interval_minutes"] == 120  # backed off
    assert update["last_fetched_at"]


@pytest.mark.asyncio
async def test_refresh_one_passes_stored_validators():
    db = _FakeDB(articles_counts=[0, 2])
    feed = _feed_row(etag='W/"tag"', last_modified="Wed, 01 Jan 2025 00:00:00 GMT")

    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch(
            "services.feed_refresh.fetch_and_parse_conditional",
            return_value=ConditionalFetch(not_modified=False, parsed=_parsed(2)),
        ) as fetch,
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db, 2)),
    ):
        await refresh_one(db, feed)

    assert fetch.await_args.kwargs["etag"] == 'W/"tag"'
    assert fetch.await_args.kwargs["last_modified"] == "Wed, 01 Jan 2025 00:00:00 GMT"


@pytest.mark.asyncio
async def test_refresh_one_new_articles_shortens_interval_and_stores_cumulative_count():
    # 3 already cached, 5 after the upsert -> 2 genuinely new.
    db = _FakeDB(articles_counts=[3, 5])
    feed = _feed_row(fetch_interval_minutes=60)

    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch(
            "services.feed_refresh.fetch_and_parse_conditional",
            return_value=ConditionalFetch(
                not_modified=False, parsed=_parsed(5), etag='W/"new"'
            ),
        ),
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db, 5)),
    ):
        result = await refresh_one(db, feed)

    assert result.status == "updated"
    assert result.new_articles == 2
    assert result.upserted == 5
    assert result.total_articles == 5

    update = db.feed_updates[-1]
    # article_count is the cumulative total, NOT the 5 rows the upsert touched.
    assert "article_count" not in update  # SQL owns the count; no stale client write
    assert result.total_articles == 5
    assert update["fetch_interval_minutes"] == 30  # new content -> poll sooner
    assert update["etag"] == 'W/"new"'


@pytest.mark.asyncio
async def test_refresh_one_treats_zero_count_delta_as_unchanged():
    """The regression this pins down: ingestion reports rows *touched*, so a
    feed serving the same 5 (edited) items every poll reports 5 while nothing
    is new. Only inserted rows may drive the backoff decision — otherwise every
    feed looks perpetually active and the interval never backs off.
    """
    db = _FakeDB(articles_counts=[5, 5])  # same count before and after
    feed = _feed_row(fetch_interval_minutes=60)

    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch(
            "services.feed_refresh.fetch_and_parse_conditional",
            return_value=ConditionalFetch(not_modified=False, parsed=_parsed(5)),
        ),
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db, 5)) as upsert,
    ):
        result = await refresh_one(db, feed)

    upsert.assert_called_once()
    assert result.new_articles == 0   # ...but nothing was actually new
    assert result.upserted == 5
    assert db.feed_updates[-1]["fetch_interval_minutes"] == 120  # backed off


@pytest.mark.asyncio
async def test_refresh_one_failure_records_health_and_backs_off():
    db = _FakeDB()
    feed = _feed_row(consecutive_failures=2, fetch_interval_minutes=60)

    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch(
            "services.feed_refresh.fetch_and_parse_conditional",
            side_effect=RuntimeError("connection reset"),
        ),
    ):
        result = await refresh_one(db, feed)

    assert result.status == "failed"
    assert result.archived is False

    update = db.feed_updates[-1]
    assert update["consecutive_failures"] == 3
    assert update["health_score"] == 70  # 100 - 3*10
    assert update["last_failure_reason"] == "fetch_failed"
    assert update["fetch_interval_minutes"] == 120
    assert "archived_at" not in update


@pytest.mark.asyncio
async def test_refresh_one_auto_archives_at_threshold():
    db = _FakeDB()
    feed = _feed_row(consecutive_failures=AUTO_ARCHIVE_FAILURE_THRESHOLD - 1)

    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch(
            "services.feed_refresh.fetch_and_parse_conditional",
            side_effect=RuntimeError("gone"),
        ),
    ):
        result = await refresh_one(db, feed)

    assert result.archived is True
    update = db.feed_updates[-1]
    assert update["consecutive_failures"] == AUTO_ARCHIVE_FAILURE_THRESHOLD
    assert update["health_score"] == 0
    assert update["archived_at"]


@pytest.mark.asyncio
async def test_refresh_one_never_stores_raw_failure_details():
    db = _FakeDB()
    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch(
            "services.feed_refresh.fetch_and_parse_conditional",
            side_effect=RuntimeError("https://private.example/?token=SECRET"),
        ),
    ):
        await refresh_one(db, _feed_row())

    assert db.feed_updates[-1]["last_failure_reason"] == "fetch_failed"
    assert "SECRET" not in str(db.feed_updates)


@pytest.mark.asyncio
async def test_refresh_one_records_ssrf_rejection_as_failure():
    """A feed whose URL now resolves to a private address must be counted as a
    failure (and eventually archived), not raise out of the batch.
    """
    from services.feed_discovery import DiscoveryError

    db = _FakeDB()
    with patch(
        "services.feed_refresh.validate_fetch_url",
        side_effect=DiscoveryError("Refusing to fetch private/loopback address"),
    ):
        result = await refresh_one(db, _feed_row())

    assert result.status == "failed"
    assert db.feed_updates[-1]["last_failure_reason"] == "fetch_failed"


# --------------------------------------------------------------- refresh_due

@pytest.mark.asyncio
async def test_refresh_due_caps_concurrency():
    rows = [_feed_row() for _ in range(12)]
    db = _FakeDB(feeds_result=_FakeResult(rows))

    in_flight = 0
    peak = 0

    async def fake_refresh_one(_db, feed):
        nonlocal in_flight, peak
        in_flight += 1
        peak = max(peak, in_flight)
        await asyncio.sleep(0.01)
        in_flight -= 1
        return feed_refresh.RefreshResult(feed_id=feed["id"], status="updated")

    with patch("services.feed_refresh.refresh_one", side_effect=fake_refresh_one):
        results = await refresh_due(db, limit=12, max_concurrency=3)

    assert len(results) == 12
    assert peak <= 3


@pytest.mark.asyncio
async def test_refresh_due_isolates_unexpected_errors():
    rows = [_feed_row(), _feed_row(), _feed_row()]
    db = _FakeDB(feeds_result=_FakeResult(rows))

    async def flaky(_db, feed):
        if feed["id"] == rows[1]["id"]:
            raise KeyError("malformed row")
        return feed_refresh.RefreshResult(feed_id=feed["id"], status="updated")

    with patch("services.feed_refresh.refresh_one", side_effect=flaky):
        results = await refresh_due(db, limit=10, max_concurrency=5)

    assert len(results) == 3
    assert [r.status for r in results] == ["updated", "failed", "updated"]
    assert results[1].feed_id == rows[1]["id"]


@pytest.mark.asyncio
async def test_refresh_due_returns_empty_when_nothing_due():
    db = _FakeDB(feeds_result=_FakeResult([]))
    with patch("services.feed_refresh.refresh_one") as one:
        assert await refresh_due(db) == []
    one.assert_not_called()


@pytest.mark.asyncio
async def test_refresh_due_uses_env_defaults(monkeypatch):
    monkeypatch.setenv("FEED_REFRESH_BATCH_SIZE", "7")
    db = _FakeDB(feeds_result=_FakeResult([]))
    await refresh_due(db)
    assert dict(db.feeds.ops)["limit"] == (7,)


def test_summarize_counts_by_status():
    results = [
        feed_refresh.RefreshResult(feed_id="a", status="updated", new_articles=3),
        feed_refresh.RefreshResult(feed_id="b", status="not_modified"),
        feed_refresh.RefreshResult(feed_id="c", status="failed", archived=True),
    ]
    assert summarize(results) == {
        "processed": 3,
        "updated": 1,
        "not_modified": 1,
        "failed": 1,
        "archived": 1,
        "new_articles": 3,
    }


@pytest.mark.asyncio
@pytest.mark.parametrize('previous_fetch', [None, '2026-10-08T00:00:00+00:00'])
async def test_first_successful_fetch_carries_historical_context(previous_fetch):
    db = _FakeDB(articles_counts=[0, 1])
    feed = _feed_row(last_fetched_at=previous_fetch)
    with (
        patch('services.feed_refresh.validate_fetch_url', side_effect=lambda u: u),
        patch('services.feed_refresh.fetch_and_parse_conditional',
              return_value=ConditionalFetch(not_modified=False, parsed=_parsed(1))),
        patch('services.feed_refresh.ingest_articles', side_effect=_ingested(db, 1)) as ingest,
    ):
        await refresh_one(db, feed)
    assert ingest.call_args.kwargs['backfill'] is (previous_fetch is None)
    assert ingest.call_args.kwargs['backfill_reason'] == ('initial_fetch' if previous_fetch is None else None)


# ------------------------------------------------- first-fetch admission gate

def _fetched(articles):
    parsed = ParsedFeed(title="Feed", url="https://example.com", articles=articles)
    return ConditionalFetch(not_modified=False, parsed=parsed)


def _comment_items(n=4):
    return [ParsedArticle(title=f"C{i}", url=f"https://example.com/post/#comment-{i}") for i in range(n)]


@pytest.mark.asyncio
async def test_first_fetch_archives_comment_feed_without_storing_items():
    db = _FakeDB(articles_counts=[0, 0])
    feed = _feed_row(last_fetched_at=None, admitted_at=None)
    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch("services.feed_refresh.fetch_and_parse_conditional", return_value=_fetched(_comment_items())),
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db)) as upsert,
    ):
        result = await refresh_one(db, feed)

    upsert.assert_not_called()
    assert result.status == "failed" and result.archived is True
    update = db.feed_updates[-1]
    assert update["archived_at"] and update["last_fetched_at"]
    assert update["last_failure_reason"] == "Excluded before admission: comment feed"
    assert "consecutive_failures" not in update


@pytest.mark.asyncio
async def test_first_fetch_archives_mirror_of_existing_source():
    db = _FakeDB(articles_counts=[0, 0])
    feed = _feed_row(last_fetched_at=None, admitted_at=None)
    mirror = ("mirror", {"feed_id": "existing-id", "feed_url": "https://example.com/feed/"})
    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch("services.feed_refresh.fetch_and_parse_conditional", return_value=_fetched(_parsed(6).articles)),
        patch("services.feed_refresh.new_source_rejection", return_value=mirror) as gate,
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db)) as upsert,
    ):
        result = await refresh_one(db, feed)

    upsert.assert_not_called()
    assert gate.call_args.kwargs["exclude_feed_id"] == feed["id"]
    assert result.archived is True
    assert db.feed_updates[-1]["last_failure_reason"] == (
        "Excluded before admission: duplicates existing source existing-id"
    )


@pytest.mark.asyncio
async def test_first_fetch_keeps_a_source_someone_already_subscribed_to():
    db = _FakeDB(articles_counts=[0, 4])
    db.subscribers = 1
    feed = _feed_row(last_fetched_at=None, admitted_at=None)
    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch("services.feed_refresh.fetch_and_parse_conditional", return_value=_fetched(_comment_items())),
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db, 4)) as upsert,
    ):
        result = await refresh_one(db, feed)

    upsert.assert_called_once()
    assert result.status == "updated"
    assert "archived_at" not in db.feed_updates[-1]


@pytest.mark.asyncio
async def test_admitted_sources_skip_the_admission_gate():
    db = _FakeDB(articles_counts=[2, 2])
    feed = _feed_row(last_fetched_at="2026-10-01T00:00:00+00:00", admitted_at="2026-10-01T00:00:00+00:00")
    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch("services.feed_refresh.fetch_and_parse_conditional", return_value=_fetched(_comment_items())),
        patch("services.feed_refresh.new_source_rejection") as gate,
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db, 0)),
    ):
        result = await refresh_one(db, feed)

    gate.assert_not_called()
    assert result.status == "updated"


@pytest.mark.asyncio
async def test_sources_too_small_to_judge_are_checked_again_later():
    # Two items stored at the first fetch; the source now shows enough
    # comment items to be judged even though last_fetched_at is set.
    db = _FakeDB(articles_counts=[2, 2])
    feed = _feed_row(last_fetched_at="2026-10-01T00:00:00+00:00", admitted_at=None)
    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch("services.feed_refresh.fetch_and_parse_conditional", return_value=_fetched(_comment_items())),
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db)) as upsert,
    ):
        result = await refresh_one(db, feed)

    upsert.assert_not_called()
    assert result.archived is True


@pytest.mark.asyncio
async def test_concurrent_new_sources_check_and_store_one_at_a_time():
    """Aliases promoted together land in the same refresh batch; the second
    check must see the first one's stored items."""
    import time

    events: list[str] = []

    def gate(db, urls, exclude_feed_id=None):
        events.append(f"check:{exclude_feed_id}")
        return None

    def ingest(db, feed_id, articles, **kwargs):
        events.append(f"start:{feed_id}")
        time.sleep(0.05)
        events.append(f"end:{feed_id}")
        return IngestResult(touched=len(articles), inserted=len(articles), total=len(articles))

    db = _FakeDB()
    feeds = [_feed_row(last_fetched_at=None, admitted_at=None) for _ in range(2)]
    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch("services.feed_refresh.fetch_and_parse_conditional", return_value=_fetched(_parsed(6).articles)),
        patch("services.feed_refresh.new_source_rejection", side_effect=gate),
        patch("services.feed_refresh.ingest_articles", side_effect=ingest),
    ):
        await asyncio.gather(*(refresh_one(db, feed) for feed in feeds))

    first, second = (events.index(f"check:{f['id']}") for f in feeds)
    later_check = max(first, second)
    earlier_id = feeds[0]["id"] if first < second else feeds[1]["id"]
    assert events.index(f"end:{earlier_id}") < later_check


@pytest.mark.asyncio
async def test_source_is_admitted_once_enough_items_are_stored():
    db = _FakeDB(articles_counts=[0, 6])
    feed = _feed_row(last_fetched_at=None, admitted_at=None)
    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch("services.feed_refresh.fetch_and_parse_conditional", return_value=_fetched(_parsed(6).articles)),
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db, 6)),
    ):
        await refresh_one(db, feed)
    assert db.feed_updates[-1]["admitted_at"]

    # A small-window feed: the stored total reached five, but this fetch only
    # showed three items, too few to judge, so it stays under admission.
    db = _FakeDB(articles_counts=[3, 6])
    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch("services.feed_refresh.fetch_and_parse_conditional", return_value=_fetched(_parsed(3).articles)),
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db, 3)),
    ):
        await refresh_one(db, _feed_row(last_fetched_at=None, admitted_at=None))
    assert "admitted_at" not in db.feed_updates[-1]


@pytest.mark.asyncio
async def test_gate_applies_the_comment_url_rule_to_metadata_only_imports():
    db = _FakeDB(articles_counts=[0, 0])
    feed = _feed_row(url="https://example.com/comments/feed/", last_fetched_at=None, admitted_at=None)
    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch("services.feed_refresh.fetch_and_parse_conditional", return_value=_fetched(_parsed(6).articles)),
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db)) as upsert,
    ):
        result = await refresh_one(db, feed)
    upsert.assert_not_called()
    assert result.archived is True


@pytest.mark.asyncio
async def test_rows_without_the_admission_column_keep_the_old_behavior():
    db = _FakeDB(articles_counts=[0, 4])
    feed = _feed_row(last_fetched_at=None)  # migration not applied yet
    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch("services.feed_refresh.fetch_and_parse_conditional", return_value=_fetched(_comment_items())),
        patch("services.feed_refresh.new_source_rejection") as gate,
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db, 4)),
    ):
        result = await refresh_one(db, feed)
    gate.assert_not_called()
    assert result.status == "updated"
    assert "admitted_at" not in db.feed_updates[-1]


@pytest.mark.asyncio
@pytest.mark.parametrize('articles,counts,outcome,missing,duplicates', [
    ([], [0, 0], 'empty_feed', 0, 0),
    ([ParsedArticle(title='no link', url='')], [0, 0], 'no_usable_entries', 1, 0),
    ([ParsedArticle(title='one', url='https://e.test/a')] * 2, [1, 1], 'unchanged', 0, 1),
    ([ParsedArticle(title='new', url='https://e.test/b')], [1, 2], 'updated', 0, 0),
])
async def test_refresh_diagnoses_empty_missing_duplicate_and_new_entries(articles, counts, outcome, missing, duplicates):
    db = _FakeDB(articles_counts=counts)
    with (
        patch('services.feed_refresh.validate_fetch_url', side_effect=lambda u: u),
        patch('services.feed_refresh.fetch_and_parse_conditional', return_value=_fetched(articles)),
        patch('services.feed_refresh.ingest_articles', side_effect=_ingested(db, 0)),
    ):
        await refresh_one(db, _feed_row())
    result = db.feed_updates[-1]['last_fetch_result']
    assert result['outcome'] == outcome
    assert result['entries_seen'] == len(articles)
    assert result['missing_url'] == missing and result['duplicate_entries'] == duplicates
    assert result['new_articles'] == (1 if outcome == 'updated' else 0)


@pytest.mark.asyncio
async def test_zero_article_source_downloads_body_and_ingest_failure_is_retriable():
    db = _FakeDB(articles_counts=[0])
    with (
        patch('services.feed_refresh.validate_fetch_url', side_effect=lambda u: u),
        patch('services.feed_refresh.fetch_and_parse_conditional', return_value=_fetched(_parsed(2).articles)) as fetch,
        patch('services.feed_refresh.ingest_articles', side_effect=RuntimeError('token=SECRET')),
    ):
        result = await refresh_one(db, _feed_row(article_count=0, etag='old', last_modified='old'))
    assert fetch.call_args.kwargs == {'etag': None, 'last_modified': None}
    assert result.status == 'failed' and result.error == 'ingest_failed'
    update = db.feed_updates[-1]
    assert update['last_fetch_result']['entries_seen'] == 2
    assert update['fetch_interval_minutes'] == 120
    assert 'etag' not in update and 'article_count' not in update
    assert 'SECRET' not in str(db.feed_updates) + str(result)


@pytest.mark.asyncio
@pytest.mark.parametrize('exception,outcome', [(TimeoutError(), 'fetch_timeout'), (ValueError('bad XML'), 'parse_failed')])
async def test_failures_have_safe_nonempty_diagnostics(exception, outcome):
    db = _FakeDB()
    with patch('services.feed_refresh.validate_fetch_url', side_effect=exception):
        result = await refresh_one(db, _feed_row())
    assert result.error == outcome
    assert db.feed_updates[-1]['last_fetch_result']['outcome'] == outcome


def test_missing_exact_count_cannot_silently_zero_the_cache():
    db = _FakeDB(articles_counts=[None])
    with pytest.raises(RuntimeError, match='Article count unavailable'):
        feed_refresh.count_articles(db, 'source')


@pytest.mark.asyncio
async def test_forced_admin_refresh_recounts_even_with_existing_validators():
    db = _FakeDB(articles_counts=[3, 3])
    with (
        patch('services.feed_refresh.validate_fetch_url', side_effect=lambda u: u),
        patch('services.feed_refresh.fetch_and_parse_conditional', return_value=_fetched(_parsed(3).articles)) as fetch,
        patch('services.feed_refresh.ingest_articles', side_effect=_ingested(db, 0)),
    ):
        result = await refresh_one(db, _feed_row(article_count=999, etag='old'), force=True)
    assert fetch.call_args.kwargs['etag'] is None
    assert result.total_articles == 3
    assert 'article_count' not in db.feed_updates[-1]


@pytest.mark.asyncio
async def test_partial_ingest_retry_downloads_body_even_with_a_nonzero_count():
    db = _FakeDB(articles_counts=[1, 2])
    with (
        patch('services.feed_refresh.validate_fetch_url', side_effect=lambda u: u),
        patch('services.feed_refresh.fetch_and_parse_conditional', return_value=_fetched(_parsed(2).articles)) as fetch,
        patch('services.feed_refresh.ingest_articles', side_effect=_ingested(db, 1)),
    ):
        result = await refresh_one(db, _feed_row(article_count=1, etag='old', last_modified='old',
            last_fetch_result={'outcome': 'ingest_failed'}))
    assert fetch.call_args.kwargs == {'etag': None, 'last_modified': None}
    assert result.total_articles == 2
    assert db.feed_updates[-1]['last_failure_reason'] is None


@pytest.mark.asyncio
async def test_304_reports_the_maintained_count_without_counting_or_ingesting():
    db = _FakeDB(articles_counts=[999])
    with (
        patch('services.feed_refresh.validate_fetch_url', side_effect=lambda u: u),
        patch('services.feed_refresh.fetch_and_parse_conditional', return_value=ConditionalFetch(not_modified=True)),
        patch('services.feed_refresh.ingest_articles', side_effect=_ingested(db)) as ingest,
    ):
        result = await refresh_one(db, _feed_row(article_count=20))
    ingest.assert_not_called()
    assert db.count_calls == []
    assert result.status == 'not_modified' and result.total_articles == 20
    assert db.feed_updates[-1]['last_fetch_result']['total_articles'] == 20


@pytest.mark.parametrize('value', [None, -1, True, '20', []])
def test_reconcile_rejects_invalid_counts(value):
    db = _FakeDB(articles_counts=[value])
    with pytest.raises(RuntimeError, match='Article count unavailable'):
        feed_refresh.count_articles(db, 'source')


# ------------------------------------------------- fingerprint, drain, storage

@pytest.mark.asyncio
async def test_unchanged_item_fingerprint_skips_the_ingest_round_trip():
    parsed = _parsed(3)
    fingerprint = feed_refresh.items_fingerprint(parsed.articles)
    db = _FakeDB()
    feed = _feed_row(article_count=3, last_items_fingerprint=fingerprint, fetch_interval_minutes=60)
    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch("services.feed_refresh.fetch_and_parse_conditional", return_value=_fetched(parsed.articles)),
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db)) as ingest,
        patch("services.feed_refresh.resolve_feed_language") as language,
    ):
        result = await refresh_one(db, feed)
    ingest.assert_not_called()
    language.assert_not_called()
    assert result.status == "updated" and result.new_articles == 0 and result.total_articles == 3
    update = db.feed_updates[-1]
    assert update["last_items_fingerprint"] == fingerprint
    assert update["last_fetch_result"]["items_unchanged"] is True
    assert update["fetch_interval_minutes"] == 120


@pytest.mark.asyncio
@pytest.mark.parametrize("overrides,force", [
    ({"last_items_fingerprint": "stale"}, False),           # items changed
    ({}, True),                                              # admin force
    ({"article_count": 0}, False),                           # nothing stored yet
    ({"last_fetch_result": {"outcome": "ingest_failed"}}, False),  # retry a failed write
    ({"admitted_at": None}, False),                          # admission gate re-runs
])
async def test_fingerprint_never_skips_work_that_must_run(overrides, force):
    parsed = _parsed(6)
    db = _FakeDB(articles_counts=[3, 3])
    feed = _feed_row(**{"article_count": 3,
                        "last_items_fingerprint": feed_refresh.items_fingerprint(parsed.articles),
                        **overrides})
    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch("services.feed_refresh.fetch_and_parse_conditional", return_value=_fetched(parsed.articles)),
        patch("services.feed_refresh.new_source_rejection", return_value=None),
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db)) as ingest,
    ):
        await refresh_one(db, feed, force=force)
    ingest.assert_called_once()


def test_item_fingerprint_ignores_order_but_not_content():
    first, second = _parsed(2).articles
    assert feed_refresh.items_fingerprint([first, second]) == feed_refresh.items_fingerprint([second, first])
    edited = ParsedArticle(title=first.title + "!", url=first.url, content=first.content)
    assert feed_refresh.items_fingerprint([edited, second]) != feed_refresh.items_fingerprint([first, second])


@pytest.mark.asyncio
async def test_refresh_due_drains_full_batches_until_nothing_is_due():
    batches = [[_feed_row() for _ in range(3)], [_feed_row() for _ in range(3)], [_feed_row()]]
    db = _FakeDB()
    calls = []

    def select(_db, limit):
        calls.append(limit)
        return batches[len(calls) - 1] if len(calls) <= len(batches) else []

    async def done(_db, feed):
        return feed_refresh.RefreshResult(feed_id=feed["id"], status="updated")

    with (
        patch("services.feed_refresh.select_due_feeds", side_effect=select),
        patch("services.feed_refresh.refresh_one", side_effect=done),
    ):
        results = await refresh_due(db, limit=3, max_concurrency=2)
    assert len(results) == 7 and calls == [3, 3, 3]  # third batch was short: stop


@pytest.mark.asyncio
async def test_refresh_due_attempts_a_stuck_feed_once_and_respects_the_budget():
    stuck = [_feed_row() for _ in range(2)]
    db = _FakeDB()

    async def failed(_db, feed):
        return feed_refresh.RefreshResult(feed["id"], "failed")

    async def updated(_db, feed):
        return feed_refresh.RefreshResult(feed["id"], "updated")

    with (
        patch("services.feed_refresh.select_due_feeds", return_value=stuck),
        patch("services.feed_refresh.refresh_one", side_effect=failed),
    ):
        results = await refresh_due(db, limit=2)
    assert [r.feed_id for r in results] == [f["id"] for f in stuck]
    fresh = iter([[_feed_row(), _feed_row()] for _ in range(100)])
    with (
        patch("services.feed_refresh.select_due_feeds", side_effect=lambda _db, limit: next(fresh)),
        patch("services.feed_refresh.refresh_one", side_effect=updated),
    ):
        assert len(await refresh_due(db, limit=2, budget_seconds=0)) == 2


@pytest.mark.asyncio
async def test_refresh_pauses_at_the_storage_limit(monkeypatch, caplog):
    monkeypatch.setenv("DRIFTREAD_STORAGE_LIMIT_MB", "100")
    db = _FakeDB(feeds_result=_FakeResult([_feed_row()]))
    db.storage_bytes = 100 * 1024 * 1024
    with patch("services.feed_refresh.refresh_one") as one:
        assert await refresh_due(db) == []
    one.assert_not_called()
    assert "paused" in caplog.text
    monkeypatch.setenv("DRIFTREAD_STORAGE_LIMIT_MB", "0")  # guard disabled
    assert not feed_refresh.storage_exhausted(db)


@pytest.mark.asyncio
@pytest.mark.parametrize("stored,has_title,renamed", [
    ("Untitled", True, True),     # the placeholder gets the feed's own title
    ("My name", True, False),     # a real title is never touched
    ("Untitled", False, False),   # nothing better to offer
])
async def test_refresh_names_a_source_still_called_untitled(stored, has_title, renamed):
    db = _FakeDB(articles_counts=[0, 2])
    feed = _feed_row(title=stored)
    parsed = _parsed(2)
    parsed.title = "Real Title"
    parsed.has_title = has_title

    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch("services.feed_refresh.fetch_and_parse_conditional",
              return_value=ConditionalFetch(not_modified=False, parsed=parsed)),
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db, 2)),
    ):
        await refresh_one(db, feed)

    title_updates = [u for u in db.feed_updates if "title" in u]
    assert title_updates == ([{"title": "Real Title"}] if renamed else [])
    if renamed:
        assert ("eq", ("title", "Untitled")) in [op[:2] for op in db.feeds.ops]


@pytest.mark.asyncio
async def test_refresh_fills_missing_description_and_site_only():
    db = _FakeDB(articles_counts=[0, 1])
    feed = _feed_row(title="T", description=None, website_url=None)
    parsed = _parsed(1)
    parsed.description = "<p>A  blog &amp; more</p>"
    parsed.website_url = "https://example.com/"

    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch("services.feed_refresh.fetch_and_parse_conditional",
              return_value=ConditionalFetch(not_modified=False, parsed=parsed)),
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db, 1)),
    ):
        await refresh_one(db, feed)

    filled = [u for u in db.feed_updates if set(u) & {"description", "website_url"}]
    assert filled == [{"description": "A blog & more"}, {"website_url": "https://example.com/"}]
    assert ("is_", ("description", "null")) in [op[:2] for op in db.feeds.ops]


@pytest.mark.asyncio
async def test_refresh_leaves_existing_metadata_and_non_web_sites_alone():
    db = _FakeDB(articles_counts=[0, 1])
    feed = _feed_row(title="T", description="Mine", website_url=None)
    parsed = _parsed(1)
    parsed.description = "Theirs"
    parsed.website_url = "javascript:alert(1)"

    with (
        patch("services.feed_refresh.validate_fetch_url", side_effect=lambda u: u),
        patch("services.feed_refresh.fetch_and_parse_conditional",
              return_value=ConditionalFetch(not_modified=False, parsed=parsed)),
        patch("services.feed_refresh.ingest_articles", side_effect=_ingested(db, 1)),
    ):
        await refresh_one(db, feed)

    assert [u for u in db.feed_updates if set(u) & {"description", "website_url"}] == []
