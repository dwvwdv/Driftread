from __future__ import annotations
import os
import time
from unittest.mock import MagicMock

import jwt
import pytest


def _token() -> str:
    return jwt.encode(
        {
            "sub": "user-abc",
            "aud": "authenticated",
            "is_anonymous": False,
            "exp": int(time.time()) + 3600,
        },
        os.environ["SUPABASE_JWT_SECRET"],
        algorithm="HS256",
    )


def _article_row(**overrides):
    row = {
        "id": "11111111-1111-1111-1111-111111111111",
        "feed_id": "22222222-2222-2222-2222-222222222222",
        "feed_title": "Some Feed",
        "title": "Some Article",
        "url": "https://example.com/a",
        "summary": "short summary",
        "snippet": "a <b>match</b> snippet",
        "author": "Jane",
        "published_at": "2026-08-14T10:00:00+00:00",
        "fetched_at": "2026-08-14T10:05:00+00:00",
        "is_read": False,
        "is_bookmarked": False,
        "rank": 0.5,
    }
    row.update(overrides)
    return row


def _feed_row(**overrides):
    row = {
        "id": "22222222-2222-2222-2222-222222222222",
        "title": "Some Feed",
        "url": "https://example.com/feed.xml",
        "description": "a feed about things",
        "snippet": "a feed about <b>things</b>",
        "website_url": "https://example.com",
        "language": "en",
        "category": "Tech",
        "tags": [],
        "article_count": 3,
        "created_at": "2026-08-14T10:00:00+00:00",
        "rank": 0.5,
    }
    row.update(overrides)
    return row


# --- /search/articles -----------------------------------------------------


def test_search_articles_calls_rpc_with_query_and_no_user(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[_article_row()])

    resp = c.get("/api/search/articles", params={"q": "hello world"})

    assert resp.status_code == 200
    body = resp.json()
    assert len(body["items"]) == 1
    assert body["items"][0]["is_read"] is False
    assert body["items"][0]["feed_title"] == "Some Feed"
    name, params = mock_db.rpc.call_args[0]
    assert name == "search_publications"
    assert params["p_query"] == "hello world"
    assert params["p_user_id"] is None


def test_search_articles_passes_user_id_when_authenticated(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(
        data=[_article_row(is_read=True, is_bookmarked=True)]
    )

    resp = c.get(
        "/api/search/articles",
        params={"q": "hello"},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    body = resp.json()
    assert body["items"][0]["is_read"] is True
    assert body["items"][0]["is_bookmarked"] is True
    _, params = mock_db.rpc.call_args[0]
    assert params["p_user_id"] == "user-abc"


def test_search_articles_passes_language_filter(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[])

    resp = c.get("/api/search/articles", params={"q": "hello", "language": "en"})

    assert resp.status_code == 200
    _, params = mock_db.rpc.call_args[0]
    assert params["p_language"] == "en"


def test_search_articles_requires_non_empty_query(client):
    c, _ = client
    resp = c.get("/api/search/articles", params={"q": ""})
    assert resp.status_code == 422


def test_search_articles_returns_next_cursor_on_a_full_page(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[_article_row()])

    resp = c.get("/api/search/articles", params={"q": "hello", "limit": 1})

    assert resp.status_code == 200
    assert resp.json()["next_cursor"] is not None


def test_search_articles_omits_next_cursor_on_a_partial_page(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[_article_row()])

    resp = c.get("/api/search/articles", params={"q": "hello", "limit": 20})

    assert resp.status_code == 200
    assert resp.json()["next_cursor"] is None


def test_search_articles_rejects_malformed_cursor(client):
    c, _ = client
    resp = c.get(
        "/api/search/articles",
        params={"q": "hello", "cursor": "not-valid-base64!!"},
    )
    assert resp.status_code == 400


def test_search_articles_decodes_cursor_into_rpc_params(client):
    from utils import encode_rank_cursor
    from datetime import datetime, timezone

    c, mock_db = client
    cursor = encode_rank_cursor(
        0.75,
        datetime(2026, 8, 14, 10, 0, 0, tzinfo=timezone.utc),
        "11111111-1111-1111-1111-111111111111",
    )
    from utils import cursor_scope, encode_scoped_cursor
    cursor = encode_scoped_cursor(cursor, cursor_scope("search_publications", q="hello", language=None, user_id=None))
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[])

    resp = c.get("/api/search/articles", params={"q": "hello", "cursor": cursor})

    assert resp.status_code == 200
    _, params = mock_db.rpc.call_args[0]
    assert params["p_cursor_rank"] == 0.75
    assert params["p_cursor_sort_at"] == "2026-08-14T10:00:00+00:00"
    assert params["p_cursor_id"] == "11111111-1111-1111-1111-111111111111"


@pytest.mark.parametrize("path", ["/api/search/articles", "/api/search/feeds"])
def test_cjk_query_is_rewritten_for_the_bigram_index(client, path):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[])
    resp = c.get(path, params={"q": "半導體"})
    assert resp.status_code == 200
    assert mock_db.rpc.call_args[0][1]["p_query"] == ' "半导 导体" '  # folded to Simplified, like the index


def test_cjk_results_get_a_marked_snippet_around_the_match(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[
        _article_row(summary="今天談台灣半導體產業", snippet="今天談台灣半導體產業"),
        _article_row(id="33333333-3333-3333-3333-333333333333", summary="AI 與半導體",
                     snippet="<b>AI</b> 與半導體"),
    ])
    resp = c.get("/api/search/articles", params={"q": "半導體 AI"})
    snippets = [item["snippet"] for item in resp.json()["items"]]
    # ts_headline found nothing to mark in the first row; the second already
    # marks the English word and stays as it was.
    assert snippets == ["今天談台灣<b>半導體</b>產業", "<b>AI</b> 與半導體"]


def test_cjk_feed_snippet_comes_from_the_plain_description(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[
        _feed_row(description="<p>專寫<em>晶片</em>的部落格</p>", snippet="<p>專寫晶片的部落格</p>"),
    ])
    resp = c.get("/api/search/feeds", params={"q": "晶片"})
    assert resp.json()["items"][0]["snippet"] == "專寫<b>晶片</b>的部落格"


def test_recent_order_uses_its_own_function_and_cursor_scope(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[_article_row()])
    resp = c.get("/api/search/articles", params={"q": "hello", "sort": "recent", "limit": 1})
    assert resp.status_code == 200
    name, params = mock_db.rpc.call_args[0]
    assert name == "search_publications_recent"
    assert params["p_subscribed_only"] is False and params["p_cursor_sort_at"] is None
    cursor = resp.json()["next_cursor"]

    resp = c.get("/api/search/articles", params={"q": "hello", "sort": "recent", "cursor": cursor})
    assert resp.status_code == 200
    params = mock_db.rpc.call_args[0][1]
    assert params["p_cursor_sort_at"] and params["p_cursor_id"] == _article_row()["id"]
    # A cursor from the time order can't continue the relevance order.
    resp = c.get("/api/search/articles", params={"q": "hello", "cursor": cursor})
    assert resp.status_code == 400


def test_search_in_one_source_uses_its_own_function_and_cursor_scope(client):
    c, mock_db = client
    feed = "22222222-2222-2222-2222-222222222222"
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[_article_row()])
    resp = c.get("/api/search/articles", params={"q": "hello", "feed_id": feed, "limit": 1, "sort": "relevance"})
    assert resp.status_code == 200
    name, params = mock_db.rpc.call_args[0]
    assert name == "search_feed_publications"
    assert params["p_feed_id"] == feed and params["p_cursor_sort_at"] is None
    cursor = resp.json()["next_cursor"]
    resp = c.get("/api/search/articles", params={"q": "hello", "feed_id": feed, "cursor": cursor})
    assert resp.status_code == 200
    assert mock_db.rpc.call_args[0][1]["p_cursor_id"] == _article_row()["id"]
    # Bound to the source: another source or the whole catalogue rejects it.
    other = "33333333-3333-3333-3333-333333333333"
    assert c.get("/api/search/articles", params={"q": "hello", "feed_id": other, "cursor": cursor}).status_code == 400
    assert c.get("/api/search/articles", params={"q": "hello", "cursor": cursor}).status_code == 400
    assert c.get("/api/search/articles", params={"q": "hello", "feed_id": "nope"}).status_code == 422


def test_recent_order_rejects_an_unknown_sort(client):
    c, _ = client
    assert c.get("/api/search/articles", params={"q": "x", "sort": "oldest"}).status_code == 422


def test_search_articles_subscribed_only_uses_the_callers_scope(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[_article_row()])

    resp = c.get(
        "/api/search/articles",
        params={"q": "hello", "subscribed_only": "true", "limit": 1},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    name, params = mock_db.rpc.call_args[0]
    assert name == "search_subscribed_publications"
    assert params["p_user_id"] == "user-abc"
    assert params["p_query"] == "hello"
    cursor = resp.json()["next_cursor"]
    # A cursor from the subscribed scope can't continue the public search.
    resp = c.get(
        "/api/search/articles",
        params={"q": "hello", "cursor": cursor},
        headers={"Authorization": f"Bearer {_token()}"},
    )
    assert resp.status_code == 400


def test_search_articles_subscribed_only_requires_sign_in(client):
    c, mock_db = client

    resp = c.get("/api/search/articles", params={"q": "hello", "subscribed_only": "true"})

    assert resp.status_code == 401
    mock_db.rpc.assert_not_called()


# --- /search/feeds ----------------------------------------------------------


def test_search_feeds_calls_rpc_with_query(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[_feed_row()])

    resp = c.get("/api/search/feeds", params={"q": "things"})

    assert resp.status_code == 200
    body = resp.json()
    assert len(body["items"]) == 1
    assert body["items"][0]["title"] == "Some Feed"
    name, params = mock_db.rpc.call_args[0]
    assert name == "search_feeds"
    assert params["p_query"] == "things"


def test_search_feeds_requires_non_empty_query(client):
    c, _ = client
    resp = c.get("/api/search/feeds", params={"q": ""})
    assert resp.status_code == 422


def test_search_feeds_returns_next_cursor_on_a_full_page(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[_feed_row()])

    resp = c.get("/api/search/feeds", params={"q": "things", "limit": 1})

    assert resp.status_code == 200
    assert resp.json()["next_cursor"] is not None


def test_search_feeds_rejects_malformed_cursor(client):
    c, _ = client
    resp = c.get(
        "/api/search/feeds",
        params={"q": "things", "cursor": "not-valid-base64!!"},
    )
    assert resp.status_code == 400


def test_search_feeds_adds_source_activity_from_one_lookup(client):
    c, mock_db = client
    row = _feed_row()
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[row])
    lookup = mock_db.table.return_value.select.return_value.in_.return_value
    lookup.execute.return_value = MagicMock(data=[{
        "id": row["id"], "latest_article_at": "2026-12-20T10:00:00Z", "last_ok_at": "2026-12-22T00:00:00Z",
        "last_fetch_result": {"outcome": "updated", "at": "2026-12-22T00:00:00Z"},
    }])
    item = c.get("/api/search/feeds", params={"q": "things"}).json()["items"][0]
    assert item["latest_article_at"].startswith("2026-12-20T10:00:00")
    assert item["last_fetch_result"]["outcome"] == "updated"
    mock_db.table.assert_called_with("feeds")
    assert mock_db.table.return_value.select.return_value.in_.call_args.args == ("id", [str(row["id"])])


def test_search_feeds_still_answers_when_the_activity_lookup_fails(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[_feed_row()])
    mock_db.table.return_value.select.return_value.in_.return_value.execute.side_effect = RuntimeError("down")
    resp = c.get("/api/search/feeds", params={"q": "things"})
    assert resp.status_code == 200
    assert resp.json()["items"][0]["latest_article_at"] is None


def test_results_carry_the_title_words_a_traditional_query_matched(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[
        _article_row(title="台湾半导体产业", summary="简体摘要", snippet="简体摘要"),
    ])
    resp = c.get("/api/search/articles", params={"q": "半導體"})
    assert resp.json()["items"][0]["title_terms"] == ["半导体"]
