"""Read-only MCP tools called directly: per-user scope and content rights.

The protocol path is covered by test_mcp.py; these call the tool functions
with a stand-in request context so every branch of `article` (the one tool
that can return full text) is pinned.
"""
from __future__ import annotations

from datetime import date
from types import SimpleNamespace
from uuid import UUID

import pytest

from auth import AuthUser
from services import mcp_server

ARTICLE_ID = UUID("11111111-1111-1111-1111-111111111111")
FEED_ID = "22222222-2222-2222-2222-222222222222"


class _Query:
    def __init__(self, db, table):
        self.db, self.table, self.filters = db, table, []

    def select(self, columns):
        self.filters.append(("select", columns))
        return self

    def eq(self, column, value):
        self.filters.append(("eq", column, value))
        return self

    def is_(self, column, value):
        self.filters.append(("is", column, value))
        return self

    def maybe_single(self):
        return self

    def execute(self):
        self.db.queries.append((self.table, self.filters))
        return self.db.subscription


class _DB:
    def __init__(self, subscription):
        self.subscription = subscription
        self.queries: list = []

    def table(self, name):
        return _Query(self, name)


def _ctx(db, user_id="owner"):
    request = SimpleNamespace(state=SimpleNamespace(driftread_user=AuthUser(user_id), driftread_db=db))
    return SimpleNamespace(request_context=SimpleNamespace(request=request))


def _row(**extra):
    row = {"id": str(ARTICLE_ID), "feed_id": FEED_ID, "title": "T", "url": "https://example.com/a",
           "content": "<p>full text</p>", "fulltext_allowed": True, "current_revision_id": "rev",
           "feed_archived_at": None}
    row.update(extra)
    return row


@pytest.fixture
def publication(monkeypatch):
    holder = {"row": _row()}
    monkeypatch.setattr("services.publications.get_publication", lambda _db, _id: holder["row"])
    return holder


def test_article_returns_full_text_only_when_rights_allow(publication):
    db = _DB(SimpleNamespace(data={"feed_id": FEED_ID}))
    result = mcp_server.article(_ctx(db), ARTICLE_ID)
    assert result["content"] == "<p>full text</p>"
    # Excerpt allowlist: no service-only state.
    assert "current_revision_id" not in result and "feed_archived_at" not in result

    publication["row"] = _row(fulltext_allowed=False)
    assert mcp_server.article(_ctx(db), ARTICLE_ID)["content"] is None


def test_article_checks_the_callers_own_active_subscription(publication):
    db = _DB(SimpleNamespace(data={"feed_id": FEED_ID}))
    mcp_server.article(_ctx(db, "user-42"), ARTICLE_ID)
    (table, filters), = db.queries
    assert table == "user_feeds"
    assert ("eq", "user_id", "user-42") in filters
    assert ("eq", "feed_id", FEED_ID) in filters
    assert ("is", "muted_at", "null") in filters


@pytest.mark.parametrize("subscription", [SimpleNamespace(data=None), None],
                         ids=["not-subscribed", "bare-none"])
def test_article_outside_the_callers_subscriptions_reads_as_missing(publication, subscription):
    with pytest.raises(ValueError, match="Article not found"):
        mcp_server.article(_ctx(_DB(subscription)), ARTICLE_ID)


def test_article_that_does_not_exist_reads_as_missing(publication):
    publication["row"] = None
    db = _DB(SimpleNamespace(data={"feed_id": FEED_ID}))
    with pytest.raises(ValueError, match="Article not found"):
        mcp_server.article(_ctx(db), ARTICLE_ID)
    assert db.queries == []


def test_digest_is_scoped_to_the_caller(monkeypatch):
    seen = {}

    def fake_digest(db, user_id, day, tz, limit):
        seen.update(user_id=user_id, day=day, tz=tz, limit=limit)
        return {"items": []}

    monkeypatch.setattr(mcp_server, "daily_digest", fake_digest)
    assert mcp_server.digest(_ctx(object(), "user-7"), date(2026, 12, 22), "Asia/Taipei", 5) == {"items": []}
    assert seen == {"user_id": "user-7", "day": date(2026, 12, 22), "tz": "Asia/Taipei", "limit": 5}
