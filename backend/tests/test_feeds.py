from __future__ import annotations
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from postgrest.exceptions import APIError


def test_get_feed_postgrest_error_is_mapped_not_a_bare_500(client):
    # Proves errors.map_postgrest_error is actually wired up as a FastAPI
    # exception handler (main.py), not just correct in isolation — an
    # APIError raised out of a real .execute() call must come back as the
    # mapped status/body, not propagate as an unhandled exception.
    c, mock_db = client
    chain = mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value
    chain.maybe_single.return_value.execute.side_effect = APIError(
        {"message": "duplicate key value violates unique constraint", "code": "23505"}
    )

    resp = c.get(f"/api/feeds/{uuid4()}")

    assert resp.status_code == 409
    assert resp.json() == {"detail": "資料已經存在"}


@pytest.mark.parametrize("execute_return", [MagicMock(data=None), None])
def test_get_feed_not_found_returns_404(client, execute_return):
    # Real postgrest-py's .single() raises APIError (PGRST116) when 0 rows
    # match, instead of returning data=None — only .maybe_single() does that.
    # Some postgrest-py versions have also shipped maybe_single().execute()
    # returning bare None (rather than a response object with data=None) on
    # 0 rows, so both shapes must be handled without raising AttributeError.
    c, mock_db = client
    chain = mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value
    chain.maybe_single.return_value.execute.return_value = execute_return

    resp = c.get(f"/api/feeds/{uuid4()}")

    assert resp.status_code == 404
    chain.single.assert_not_called()
    chain.maybe_single.assert_called_once()


def test_get_feed_does_not_wildcard_select(client):
    # migration 020 added feeds.search_vector, a generated tsvector indexing
    # up to 100,000 characters of description. select("*") would fetch and
    # serialize it from PostgREST on every feed read even though the Feed
    # response model never uses it (PR #59 review, P2) — pin the explicit
    # column list instead.
    c, mock_db = client
    chain = mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value
    chain.maybe_single.return_value.execute.return_value = MagicMock(data=None)

    c.get(f"/api/feeds/{uuid4()}")

    select_args = mock_db.table.return_value.select.call_args[0]
    assert select_args[0] != "*"
    assert "search_vector" not in select_args[0]


def test_list_feeds_does_not_wildcard_select(client):
    # Same reasoning as test_get_feed_does_not_wildcard_select, but for the
    # paginated listing — up to page_size (100) rows per request, so the
    # wasted transfer scales with page size.
    c, mock_db = client
    chain = mock_db.table.return_value.select.return_value.is_.return_value.eq.return_value
    chain.order.return_value.order.return_value.range.return_value.execute.return_value = MagicMock(data=[], count=0)

    c.get("/api/feeds")

    select_args, select_kwargs = mock_db.table.return_value.select.call_args
    assert select_args[0] != "*"
    assert "search_vector" not in select_args[0]
    assert select_kwargs == {"count": "exact"}


def test_list_categories_uses_db_side_dedup(client):
    # The dedup, null-filtering and sort all happen in
    # list_feed_categories() (migration 011) now, not in Python — this
    # asserts the route calls the RPC rather than falling back to
    # `.table("feeds").select(...)`.
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(
        data=[{"category": "News"}, {"category": "Tech"}]
    )

    resp = c.get("/api/feeds/categories")

    assert resp.status_code == 200
    assert resp.json() == ["News", "Tech"]
    mock_db.rpc.assert_called_once_with("list_feed_categories", {})
    mock_db.table.assert_not_called()


def test_list_feeds_filters_by_language(client):
    # GET /feeds?language=... narrows the catalogue the same way category and
    # tag already do — this pins the query.eq("language", ...) call so the
    # combined category/language/tag filtering the frontend now offers has
    # somewhere real to land.
    c, mock_db = client
    chain = mock_db.table.return_value.select.return_value.is_.return_value.eq.return_value
    chain.eq.return_value.order.return_value.order.return_value.range.return_value.execute.return_value = MagicMock(
        data=[], count=0
    )

    resp = c.get("/api/feeds?language=en")

    assert resp.status_code == 200
    chain.eq.assert_called_once_with("language", "en")


def test_list_languages_uses_db_side_dedup(client):
    # Same shape as list_categories above, backed by list_feed_languages()
    # (migration 014).
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(
        data=[{"language": "en"}, {"language": "zh-TW"}]
    )

    resp = c.get("/api/feeds/languages")

    assert resp.status_code == 200
    assert resp.json() == ["en", "zh-TW"]
    mock_db.rpc.assert_called_once_with("list_feed_languages", {})
    mock_db.table.assert_not_called()


def test_list_feeds_filters_by_category_tag_and_escaped_search(client):
    # The other half of the catalogue filters: category (eq), tag (array
    # contains) and the free-text search, whose user string reaches .or_()
    # only through escape_postgrest_literal so a comma or parenthesis in it
    # cannot add or close a filter.
    from utils import escape_postgrest_literal

    c, mock_db = client
    base = mock_db.table.return_value.select.return_value.is_.return_value.eq.return_value
    after_category = base.eq.return_value
    after_tag = after_category.contains.return_value
    after_tag.or_.return_value.order.return_value.order.return_value.range.return_value.execute.return_value = MagicMock(
        data=[], count=0
    )

    search = "a,b)or(title.eq.x"
    resp = c.get("/api/feeds", params={"category": "News", "tag": "security", "search": search, "page": 2, "page_size": 10})

    assert resp.status_code == 200
    assert resp.json() == {"items": [], "total": 0, "page": 2, "page_size": 10}
    base.eq.assert_called_once_with("category", "News")
    after_category.contains.assert_called_once_with("tags", ["security"])
    pattern = escape_postgrest_literal(f"%{search}%")
    after_tag.or_.assert_called_once_with(f"title.ilike.{pattern},description.ilike.{pattern}")
    after_tag.or_.return_value.order.return_value.order.return_value.range.assert_called_once_with(10, 19)


def test_list_feeds_rejects_an_overlong_search(client):
    c, _ = client
    assert c.get("/api/feeds", params={"search": "x" * 201}).status_code == 422


@pytest.mark.parametrize("sort,first", [
    (None, ("created_at",)),
    ("articles", ("article_count",)),
    ("title", ("title",)),
    ("updated", ("latest_article_at",)),
])
def test_list_feeds_sort_orders_and_breaks_ties_on_id(client, sort, first):
    c, mock_db = client
    chain = mock_db.table.return_value.select.return_value.is_.return_value.eq.return_value
    chain.order.return_value.order.return_value.range.return_value.execute.return_value = MagicMock(data=[], count=0)
    resp = c.get("/api/feeds", params={"sort": sort} if sort else {})
    assert resp.status_code == 200
    assert chain.order.call_args.args == first
    chain.order.return_value.order.assert_called_once_with("id")


def test_list_feeds_rejects_an_unknown_sort(client):
    c, _ = client
    assert c.get("/api/feeds", params={"sort": "random"}).status_code == 422


def test_list_feeds_by_recent_activity_puts_sources_without_articles_last(client):
    c, mock_db = client
    chain = mock_db.table.return_value.select.return_value.is_.return_value.eq.return_value
    chain.order.return_value.order.return_value.range.return_value.execute.return_value = MagicMock(data=[], count=0)
    assert c.get("/api/feeds", params={"sort": "updated"}).status_code == 200
    assert chain.order.call_args.kwargs == {"desc": True, "nullsfirst": False}
    assert "latest_article_at" in mock_db.table.return_value.select.call_args.args[0]

