from __future__ import annotations
from dataclasses import dataclass
from datetime import datetime, timezone

import pytest

from services.articles import CHUNK_SIZE, IngestResult, ingest_articles, upsert_articles


@pytest.fixture(autouse=True)
def _runtime_discovery_on(monkeypatch):
    # The persisted switch is exercised explicitly below; the fake DB has no
    # app_settings table, so default it to "on" for the deployment-flag tests.
    monkeypatch.setattr("services.articles.runtime_enabled", lambda db: True)


@dataclass
class _FakeArticle:
    url: str | None
    title: str = "title"
    summary: str | None = None
    content: str | None = None
    author: str | None = None
    published_at: datetime | None = None


class _FakeResult:
    def __init__(self, data):
        self.data = data


class _FakeTable:
    def __init__(self):
        self.calls: list[list[dict]] = []


class _FakeDB:
    def __init__(self):
        self.articles = _FakeTable()
        self.touched = None
        self.pending = []
        self.pending_checks = 0

    def rpc(self, name, params):
        if name == "pending_article_discovery":
            self.pending_checks += 1
            assert params == {"p_feed_id": "feed-1", "p_limit": CHUNK_SIZE}
            pending = self.pending
            class PendingRequest:
                def execute(self): return _FakeResult(pending)
            return PendingRequest()
        assert name == "ingest_feed_items"
        assert params["p_feed_id"] == "feed-1"
        rows = params["p_articles"]
        self.articles.calls.append(rows)
        count = len(rows) if self.touched is None else self.touched
        total = sum(len(call) for call in self.articles.calls)
        class Request:
            def execute(self):
                return _FakeResult({"touched": count, "inserted": count, "article_count": total})
        return Request()


class _FeedQuery:
    def select(self, *args): return self
    def eq(self, *args): return self
    def limit(self, *args): return self
    def execute(self): return _FakeResult([{"id": "feed-1"}])


def test_upsert_articles_empty_list_makes_no_call():
    db = _FakeDB()
    assert upsert_articles(db, "feed-1", []) == 0
    assert db.articles.calls == []


def test_upsert_articles_skips_missing_url():
    db = _FakeDB()
    articles = [_FakeArticle(url=""), _FakeArticle(url=None), _FakeArticle(url="https://c")]
    assert upsert_articles(db, "feed-1", articles) == 1
    assert len(db.articles.calls[0]) == 1


def test_upsert_articles_dedupes_by_url_keeping_last_write():
    db = _FakeDB()
    articles = [
        _FakeArticle(url="https://a", title="first"),
        _FakeArticle(url="https://a", title="corrected"),
        _FakeArticle(url="https://b"),
    ]
    count = upsert_articles(db, "feed-1", articles)
    assert count == 2
    assert len(db.articles.calls) == 1
    rows = db.articles.calls[0]
    urls = [row["url"] for row in rows]
    assert urls == ["https://a", "https://b"]
    assert next(r for r in rows if r["url"] == "https://a")["title"] == "corrected"


def test_upsert_articles_chunks_large_batches():
    db = _FakeDB()
    articles = [_FakeArticle(url=f"https://x/{i}") for i in range(CHUNK_SIZE + 5)]
    count = upsert_articles(db, "feed-1", articles)
    assert count == CHUNK_SIZE + 5
    assert len(db.articles.calls) == 2
    assert len(db.articles.calls[0]) == CHUNK_SIZE
    assert len(db.articles.calls[1]) == 5


def test_upsert_articles_serializes_published_at():
    db = _FakeDB()
    when = datetime(2024, 1, 2, 3, 4, 5, tzinfo=timezone.utc)
    upsert_articles(db, "feed-1", [_FakeArticle(url="https://a", published_at=when)])
    row = db.articles.calls[0][0]
    assert row["published_at"] == when.isoformat()
    assert row["feed_id"] == "feed-1"


def test_unchanged_ingestion_returns_actual_changed_count(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_ENABLED", "false")
    db = _FakeDB()
    db.touched = 0
    assert upsert_articles(db, "feed-1", [_FakeArticle(url="https://a")]) == 0


def test_source_hash_tracks_content_and_summary_not_title(monkeypatch):
    monkeypatch.setenv("FEED_DISCOVERY_ENABLED", "false")
    db = _FakeDB()
    upsert_articles(db, "feed-1", [_FakeArticle(url="https://a", content="body")])
    first = db.articles.calls[-1][0]["content_hash"]
    upsert_articles(db, "feed-1", [_FakeArticle(url="https://a", content="body", title="new")])
    assert db.articles.calls[-1][0]["content_hash"] == first
    upsert_articles(db, "feed-1", [_FakeArticle(url="https://a", content="changed")])
    assert db.articles.calls[-1][0]["content_hash"] != first


def test_disabled_discovery_ingestion_never_creates_network_client(monkeypatch):
    from unittest.mock import patch
    monkeypatch.setenv("FEED_DISCOVERY_ENABLED", "false")
    with patch("httpx.AsyncClient", side_effect=AssertionError("network")):
        assert upsert_articles(_FakeDB(), "feed-1", [
            _FakeArticle(url="https://a", content='<a href="https://b.example.org">x</a>')
        ]) == 1


def test_discovery_failure_does_not_undo_durable_ingestion(monkeypatch):
    from unittest.mock import patch
    monkeypatch.setenv("FEED_DISCOVERY_ENABLED", "true")
    db = _FakeDB()
    db.table = lambda name: _FeedQuery()
    db.pending = [{"url": "https://a"}]
    with patch("services.articles.harvest_pending_articles", side_effect=RuntimeError("frontier offline")) as harvest:
        assert upsert_articles(db, "feed-1", [_FakeArticle(url="https://a")]) == 1
    assert len(db.articles.calls) == 1
    harvest.assert_called_once()


def test_ingest_reports_new_rows_and_the_maintained_count():
    db = _FakeDB()
    result = ingest_articles(db, "feed-1", [_FakeArticle(url="https://a"), _FakeArticle(url="https://b")])
    assert result == IngestResult(touched=2, inserted=2, total=2)
    assert ingest_articles(db, "feed-1", []) == IngestResult()


def test_source_html_is_parsed_only_after_storage_and_only_for_pending_versions(monkeypatch):
    from unittest.mock import patch
    monkeypatch.setenv("FEED_DISCOVERY_ENABLED", "true")
    db = _FakeDB()
    db.table = lambda name: _FeedQuery()
    db.pending = [{"url": "https://a", "content_hash": "h"}]
    original_rpc = db.rpc
    observed = []
    def rpc(name, params):
        observed.append(name)
        return original_rpc(name, params)
    db.rpc = rpc
    with patch("services.articles.harvest_pending_articles",
               side_effect=lambda *a, **k: observed.append("harvest")) as harvest:
        upsert_articles(db, "feed-1", [_FakeArticle(url="https://a", content="source HTML")])
    # Re-fetches of unchanged items cost no HTML parsing: the harvest parses
    # only the queue rows, and looks up only the hosts they link to.
    assert observed == ["ingest_feed_items", "pending_article_discovery", "harvest"]
    assert harvest.call_args.args[2] is None
    assert harvest.call_args.kwargs["pending_rows"] == db.pending
    assert "prepared" not in harvest.call_args.kwargs


def test_disabled_discovery_does_not_parse_source_html(monkeypatch):
    from unittest.mock import patch
    monkeypatch.setenv("FEED_DISCOVERY_ENABLED", "false")
    with patch("services.link_harvest.extract_document_hosts", side_effect=AssertionError("parse")):
        assert upsert_articles(_FakeDB(), "feed-1", [_FakeArticle(url="https://a")]) == 1


def test_unchanged_feed_without_pending_work_skips_global_host_index(monkeypatch):
    from unittest.mock import patch
    monkeypatch.setenv("FEED_DISCOVERY_ENABLED", "true")
    db = _FakeDB()
    db.touched = 0
    with patch("services.articles.harvest_pending_articles") as harvest:
        assert upsert_articles(db, "feed-1", [_FakeArticle(url="https://a")]) == 0
    assert db.pending_checks == 1
    harvest.assert_not_called()


def test_unchanged_feed_still_processes_old_pending_backlog(monkeypatch):
    from unittest.mock import MagicMock, patch
    monkeypatch.setenv("FEED_DISCOVERY_ENABLED", "true")
    db = _FakeDB()
    db.touched = 0
    db.pending = [{"url": "https://old.example.org", "content_hash": "historical-version"}]
    feed_query = MagicMock()
    feed_query.select.return_value.eq.return_value.limit.return_value.execute.return_value = (
        _FakeResult([{"id": "feed-1"}])
    )
    db.table = lambda name: feed_query
    with patch("services.articles.harvest_pending_articles") as harvest:
        assert upsert_articles(db, "feed-1", [_FakeArticle(url="https://a")]) == 0
    assert db.pending_checks == 1
    assert harvest.call_args.args[2] is None
    assert harvest.call_args.kwargs["pending_rows"] == db.pending


def test_ingestion_carries_explicit_historical_discovery_context():
    db = _FakeDB()
    upsert_articles(db, 'feed-1', [_FakeArticle(url='https://a')],
                    origin='historical_import', backfill=True, backfill_reason='manual_archive')
    row = db.articles.calls[0][0]
    assert row['origin'] == 'historical_import'
    assert row['backfill'] is True
    assert row['backfill_reason'] == 'manual_archive'


def test_invalid_discovery_context_cannot_reach_database():
    import pytest
    db = _FakeDB()
    with pytest.raises(ValueError):
        upsert_articles(db, 'feed-1', [], origin='untrusted')
    with pytest.raises(ValueError):
        upsert_articles(db, 'feed-1', [], backfill_reason='archive')
    assert db.articles.calls == []


def test_persisted_discovery_pause_still_stores_articles_without_frontier_work(monkeypatch):
    # #114: the deployment flag alone let every RSS refresh keep writing
    # discovery_targets after an administrator paused discovery.
    from unittest.mock import patch
    monkeypatch.setenv("FEED_DISCOVERY_ENABLED", "true")
    monkeypatch.setattr("services.articles.runtime_enabled", lambda db: False)
    db = _FakeDB()
    db.pending = [{"url": "https://a"}]
    with (
        patch("services.link_harvest.extract_document_hosts", side_effect=AssertionError("parse")),
        patch("services.articles.harvest_pending_articles", side_effect=AssertionError("harvest")),
    ):
        assert upsert_articles(db, "feed-1", [_FakeArticle(url="https://a", content="<a href='https://b.example.org'>b</a>")]) == 1
    assert len(db.articles.calls) == 1
    assert db.pending_checks == 0


def test_unreadable_discovery_switch_defers_discovery_not_ingestion(monkeypatch):
    from unittest.mock import patch
    monkeypatch.setenv("FEED_DISCOVERY_ENABLED", "true")
    def broken(db):
        raise RuntimeError("settings offline")
    monkeypatch.setattr("services.articles.runtime_enabled", broken)
    db = _FakeDB()
    with patch("services.articles.harvest_pending_articles", side_effect=AssertionError("harvest")):
        assert upsert_articles(db, "feed-1", [_FakeArticle(url="https://a")]) == 1
    assert db.pending_checks == 0


def test_discovery_switch_is_read_once_per_chunk_and_pause_applies_to_next_chunk(monkeypatch):
    from unittest.mock import patch
    monkeypatch.setenv("FEED_DISCOVERY_ENABLED", "true")
    reads = []
    def switch(db):
        reads.append(1)
        return len(reads) == 1
    monkeypatch.setattr("services.articles.runtime_enabled", switch)
    db = _FakeDB()
    articles = [_FakeArticle(url=f"https://example.org/{i}") for i in range(CHUNK_SIZE + 1)]
    with patch("services.articles.harvest_pending_articles") as harvest:
        upsert_articles(db, "feed-1", articles)
    assert len(reads) == 2
    assert len(db.articles.calls) == 2
    assert db.pending_checks == 1
    harvest.assert_not_called()  # the fake queue is empty
