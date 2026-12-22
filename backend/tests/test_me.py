from __future__ import annotations
import base64
import os
import time
from unittest.mock import MagicMock

import jwt

os.environ.setdefault("SUPABASE_JWT_SECRET", "test-jwt-secret-please-change-and-make-32-bytes-long")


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


# --- subscriptions -----------------------------------------------------------


def test_list_subscriptions_includes_custom_title(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[
            {
                "feed_id": "11111111-1111-1111-1111-111111111111",
                "custom_title": "My nickname for this feed",
                "feeds": {
                    "id": "11111111-1111-1111-1111-111111111111",
                    "title": "Original Title",
                    "url": "https://example.com/feed.xml",
                    "tags": [],
                    "article_count": 0,
                    "created_at": "2026-01-01T00:00:00Z",
                    "updated_at": "2026-01-01T00:00:00Z",
                },
            }
        ]
    )

    resp = c.get("/api/me/feeds", headers={"Authorization": f"Bearer {_token()}"})

    assert resp.status_code == 200
    body = resp.json()
    assert len(body) == 1
    assert body[0]["title"] == "Original Title"
    assert body[0]["custom_title"] == "My nickname for this feed"


def test_update_subscription_sets_custom_title(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.maybe_single.return_value.execute.return_value = MagicMock(
        data={"feed_id": "11111111-1111-1111-1111-111111111111"}
    )
    mock_db.table.return_value.update.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[]
    )

    resp = c.patch(
        "/api/me/feeds/11111111-1111-1111-1111-111111111111",
        json={"custom_title": "  My nickname  "},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 204
    update_args = mock_db.table.return_value.update.call_args[0][0]
    # Leading/trailing whitespace is trimmed before it's persisted.
    assert update_args["custom_title"] == "My nickname"


def test_update_subscription_blank_title_normalizes_to_null(client):
    """A whitespace-only title clears the custom name rather than persisting
    an empty string — "no custom title" should only have one representation."""
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.maybe_single.return_value.execute.return_value = MagicMock(
        data={"feed_id": "11111111-1111-1111-1111-111111111111"}
    )
    mock_db.table.return_value.update.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[]
    )

    resp = c.patch(
        "/api/me/feeds/11111111-1111-1111-1111-111111111111",
        json={"custom_title": "   "},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 204
    update_args = mock_db.table.return_value.update.call_args[0][0]
    assert update_args["custom_title"] is None


def test_update_subscription_404_when_not_subscribed(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.maybe_single.return_value.execute.return_value = MagicMock(
        data=None
    )

    resp = c.patch(
        "/api/me/feeds/11111111-1111-1111-1111-111111111111",
        json={"custom_title": "My nickname"},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 404
    mock_db.table.return_value.update.assert_not_called()


def test_list_subscriptions_includes_muted_at(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[
            {
                "feed_id": "11111111-1111-1111-1111-111111111111",
                "custom_title": None,
                "muted_at": "2026-02-01T00:00:00Z",
                "feeds": {
                    "id": "11111111-1111-1111-1111-111111111111",
                    "title": "Original Title",
                    "url": "https://example.com/feed.xml",
                    "tags": [],
                    "article_count": 0,
                    "created_at": "2026-01-01T00:00:00Z",
                    "updated_at": "2026-01-01T00:00:00Z",
                },
            }
        ]
    )

    resp = c.get("/api/me/feeds", headers={"Authorization": f"Bearer {_token()}"})

    assert resp.status_code == 200
    assert resp.json()[0]["muted_at"] == "2026-02-01T00:00:00Z"


def test_update_subscription_mutes_a_feed(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.maybe_single.return_value.execute.return_value = MagicMock(
        data={"feed_id": "11111111-1111-1111-1111-111111111111"}
    )
    mock_db.table.return_value.update.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[]
    )

    resp = c.patch(
        "/api/me/feeds/11111111-1111-1111-1111-111111111111",
        json={"muted": True},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 204
    update_args = mock_db.table.return_value.update.call_args[0][0]
    # Only the field the request actually sent is touched.
    assert "custom_title" not in update_args
    assert update_args["muted_at"] is not None


def test_update_subscription_unmutes_a_feed(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.maybe_single.return_value.execute.return_value = MagicMock(
        data={"feed_id": "11111111-1111-1111-1111-111111111111"}
    )
    mock_db.table.return_value.update.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[]
    )

    resp = c.patch(
        "/api/me/feeds/11111111-1111-1111-1111-111111111111",
        json={"muted": False},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 204
    update_args = mock_db.table.return_value.update.call_args[0][0]
    assert update_args["muted_at"] is None


def test_update_subscription_setting_title_does_not_touch_mute_state(client):
    """A request that only means to rename must not implicitly unmute —
    `muted` defaulting to None in the model must not be mistaken for an
    explicit "unmute" instruction."""
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.maybe_single.return_value.execute.return_value = MagicMock(
        data={"feed_id": "11111111-1111-1111-1111-111111111111"}
    )
    mock_db.table.return_value.update.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[]
    )

    resp = c.patch(
        "/api/me/feeds/11111111-1111-1111-1111-111111111111",
        json={"custom_title": "Renamed"},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 204
    update_args = mock_db.table.return_value.update.call_args[0][0]
    assert update_args == {"custom_title": "Renamed"}


def test_update_subscription_empty_body_is_a_no_op(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.maybe_single.return_value.execute.return_value = MagicMock(
        data={"feed_id": "11111111-1111-1111-1111-111111111111"}
    )

    resp = c.patch(
        "/api/me/feeds/11111111-1111-1111-1111-111111111111",
        json={},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 204
    mock_db.table.return_value.update.assert_not_called()


def test_list_bookmarks_omits_article_content(client):
    """Bookmark rows only need summary fields for the list view; returning the
    full cached article HTML in `content` would bloat every fetch for data the
    list never renders."""
    c, mock_db = client
    mock_db.rpc.return_value.limit.return_value.execute.return_value = MagicMock(
        data=[
                {
                    "id": "11111111-1111-1111-1111-111111111111",
                    "feed_id": "22222222-2222-2222-2222-222222222222",
                    "title": "Some Article",
                    "url": "https://example.com/a",
                    "summary": "short summary",
                    "author": "Jane",
                    "published_at": None,
                }
        ]
    )
    resp = c.get(
        "/api/me/bookmarks",
        headers={"Authorization": f"Bearer {_token()}"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert len(body) == 1
    assert body[0]["title"] == "Some Article"
    assert "content" not in body[0]
    assert "fetched_at" not in body[0]

    assert mock_db.rpc.call_args[0] == ("list_bookmark_publications", {"p_user_id": "user-abc", "p_bookmark_type": "favorite"})
    # The legacy whole-list endpoint is bounded.
    mock_db.rpc.return_value.limit.assert_called_with(500)


def _bookmark_row(article_id, bookmarked_at):
    return {
        "id": article_id,
        "feed_id": "22222222-2222-2222-2222-222222222222",
        "title": "Saved",
        "url": "https://example.com/a",
        "bookmarked_at": bookmarked_at,
    }


def test_bookmark_page_returns_cursor_only_when_full(client):
    c, mock_db = client
    headers = {"Authorization": f"Bearer {_token()}"}
    rows = [
        _bookmark_row("11111111-1111-1111-1111-111111111111", "2026-12-11T10:00:00.123456+00:00"),
        _bookmark_row("33333333-3333-3333-3333-333333333333", "2026-12-10T10:00:00+00:00"),
    ]
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=rows)
    resp = c.get("/api/me/bookmarks/page", params={"limit": 2, "bookmark_type": "read_later"}, headers=headers)
    assert resp.status_code == 200
    body = resp.json()
    assert [item["id"] for item in body["items"]] == [r["id"] for r in rows]
    assert "bookmarked_at" not in body["items"][0]
    assert body["next_cursor"]
    assert mock_db.rpc.call_args[0] == ("list_bookmark_publications_page", {
        "p_user_id": "user-abc", "p_bookmark_type": "read_later", "p_limit": 2,
    })

    # The cursor resumes after the last row, microseconds intact.
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=rows[:1])
    resp = c.get("/api/me/bookmarks/page", params={
        "limit": 2, "bookmark_type": "read_later", "cursor": body["next_cursor"],
    }, headers=headers)
    assert resp.status_code == 200
    assert resp.json()["next_cursor"] is None
    params = mock_db.rpc.call_args[0][1]
    assert params["p_cursor_article_id"] == "33333333-3333-3333-3333-333333333333"
    assert params["p_cursor_created_at"] == "2026-12-10T10:00:00+00:00"


def test_bookmark_page_names_each_source_with_one_lookup(client):
    c, mock_db = client
    headers = {"Authorization": f"Bearer {_token()}"}
    other = "44444444-4444-4444-4444-444444444444"
    rows = [
        _bookmark_row("11111111-1111-1111-1111-111111111111", "2026-12-11T10:00:00+00:00"),
        _bookmark_row("33333333-3333-3333-3333-333333333333", "2026-12-10T10:00:00+00:00"),
        dict(_bookmark_row("55555555-5555-5555-5555-555555555555", "2026-12-09T10:00:00+00:00"), feed_id=other),
    ]
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=rows)
    feeds = mock_db.table.return_value.select.return_value.in_
    feeds.return_value.execute.return_value = MagicMock(
        data=[{"id": "22222222-2222-2222-2222-222222222222", "title": "Example Blog"}])

    resp = c.get("/api/me/bookmarks/page", headers=headers)

    assert resp.status_code == 200
    assert [item["feed_title"] for item in resp.json()["items"]] == ["Example Blog", "Example Blog", None]
    # One lookup for the source names, one for the caller's read state.
    assert [call.args[0] for call in mock_db.table.call_args_list] == ["feeds", "user_article_reads"]
    assert [call.args[0] for call in mock_db.table.return_value.select.call_args_list] == ["id,title", "article_id"]
    feeds.assert_called_once_with("id", sorted(["22222222-2222-2222-2222-222222222222", other]))


def test_bookmark_page_without_rows_skips_the_source_lookup(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[])
    resp = c.get("/api/me/bookmarks/page", headers={"Authorization": f"Bearer {_token()}"})
    assert resp.status_code == 200
    mock_db.table.assert_not_called()


def test_bookmark_page_cursor_is_bound_to_type(client):
    c, mock_db = client
    headers = {"Authorization": f"Bearer {_token()}"}
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[
        _bookmark_row("11111111-1111-1111-1111-111111111111", "2026-12-11T10:00:00+00:00"),
    ])
    cursor = c.get("/api/me/bookmarks/page", params={"limit": 1}, headers=headers).json()["next_cursor"]
    resp = c.get("/api/me/bookmarks/page", params={
        "limit": 1, "bookmark_type": "read_later", "cursor": cursor,
    }, headers=headers)
    assert resp.status_code == 400


def test_bookmark_page_validation(client):
    c, _ = client
    headers = {"Authorization": f"Bearer {_token()}"}
    assert c.get("/api/me/bookmarks/page", params={"bookmark_type": "x"}, headers=headers).status_code == 400
    assert c.get("/api/me/bookmarks/page", params={"limit": 101}, headers=headers).status_code == 422
    assert c.get("/api/me/bookmarks/page", params={"cursor": "garbage"}, headers=headers).status_code == 400
    assert c.get("/api/me/bookmarks/page").status_code == 401


def test_bookmark_lookup_groups_by_type(client):
    c, mock_db = client
    a, b = "11111111-1111-1111-1111-111111111111", "33333333-3333-3333-3333-333333333333"
    chain = mock_db.table.return_value.select.return_value.eq.return_value.in_.return_value
    chain.execute.return_value = MagicMock(data=[
        {"article_id": a, "bookmark_type": "read_later"},
        {"article_id": b, "bookmark_type": "favorite"},
        {"article_id": a, "bookmark_type": "favorite"},
    ])
    resp = c.post("/api/me/bookmarks/lookup", json={"article_ids": [a, b, a]},
                  headers={"Authorization": f"Bearer {_token()}"})
    assert resp.status_code == 200
    assert resp.json() == {"favorite": [b, a], "read_later": [a]}
    assert mock_db.table.return_value.select.return_value.eq.call_args[0] == ("user_id", "user-abc")
    assert mock_db.table.return_value.select.return_value.eq.return_value.in_.call_args[0] == ("article_id", [a, b])


def test_bookmark_lookup_limits_and_empty(client):
    c, mock_db = client
    headers = {"Authorization": f"Bearer {_token()}"}
    resp = c.post("/api/me/bookmarks/lookup", json={"article_ids": []}, headers=headers)
    assert resp.json() == {"favorite": [], "read_later": []}
    mock_db.table.assert_not_called()
    too_many = ["11111111-1111-1111-1111-%012d" % i for i in range(201)]
    assert c.post("/api/me/bookmarks/lookup", json={"article_ids": too_many}, headers=headers).status_code == 422
    assert c.post("/api/me/bookmarks/lookup", json={"article_ids": ["x"]}, headers=headers).status_code == 422
    assert c.post("/api/me/bookmarks/lookup", json={"article_ids": []}).status_code == 401


def test_bookmark_state_reports_each_type(client):
    c, mock_db = client
    chain = mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value
    chain.execute.return_value = MagicMock(data=[{"bookmark_type": "read_later"}])
    resp = c.get(
        "/api/me/articles/11111111-1111-1111-1111-111111111111/bookmarks",
        headers={"Authorization": f"Bearer {_token()}"},
    )
    assert resp.status_code == 200
    assert resp.json() == {"favorite": False, "read_later": True}
    mock_db.table.assert_called_with("user_bookmarks")
    mock_db.table.return_value.select.assert_called_with("bookmark_type")
    assert mock_db.table.return_value.select.return_value.eq.call_args[0] == ("user_id", "user-abc")
    assert chain_eq_args(mock_db) == ("article_id", "11111111-1111-1111-1111-111111111111")
    # Never the whole list RPC the reader used to call.
    mock_db.rpc.assert_not_called()


def chain_eq_args(mock_db):
    return mock_db.table.return_value.select.return_value.eq.return_value.eq.call_args[0]


def test_bookmark_state_empty_and_validation(client):
    c, mock_db = client
    chain = mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value
    chain.execute.return_value = MagicMock(data=[])
    headers = {"Authorization": f"Bearer {_token()}"}
    resp = c.get("/api/me/articles/11111111-1111-1111-1111-111111111111/bookmarks", headers=headers)
    assert resp.json() == {"favorite": False, "read_later": False}
    assert c.get("/api/me/articles/not-a-uuid/bookmarks", headers=headers).status_code == 422
    assert c.get("/api/me/articles/11111111-1111-1111-1111-111111111111/bookmarks").status_code == 401


def test_list_bookmarks_rejects_invalid_type(client):
    c, _ = client
    resp = c.get(
        "/api/me/bookmarks",
        params={"bookmark_type": "not-a-real-type"},
        headers={"Authorization": f"Bearer {_token()}"},
    )
    assert resp.status_code == 400


def _reads_chain(mock_db, with_cursor: bool = False):
    query = mock_db.table.return_value.select.return_value.eq.return_value
    if with_cursor:
        query = query.or_.return_value
    return query.order.return_value.order.return_value.limit.return_value


def test_list_reads_returns_next_cursor_on_a_full_page(client):
    # A full page (len(items) == limit) means there may be more rows, so the
    # route must hand back a cursor the caller can use to fetch the next one.
    c, mock_db = client
    _reads_chain(mock_db).execute.return_value = MagicMock(
        data=[
            {
                "article_id": "11111111-1111-1111-1111-111111111111",
                "read_at": "2026-08-14T10:00:00+00:00",
            }
        ]
    )

    resp = c.get(
        "/api/me/reads",
        params={"limit": 1},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    body = resp.json()
    assert len(body["items"]) == 1
    assert body["next_cursor"] is not None
    mock_db.table.return_value.select.return_value.eq.return_value.or_.assert_not_called()


def test_list_reads_omits_next_cursor_on_a_partial_page(client):
    # Fewer rows than `limit` means this is the last page.
    c, mock_db = client
    _reads_chain(mock_db).execute.return_value = MagicMock(data=[])

    resp = c.get(
        "/api/me/reads",
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    body = resp.json()
    assert body == {"items": [], "next_cursor": None}


def test_list_reads_applies_keyset_filter_from_cursor(client):
    c, mock_db = client
    cursor = base64.urlsafe_b64encode(
        b"2026-08-14T10:00:00+00:00|11111111-1111-1111-1111-111111111111"
    ).decode()
    from utils import cursor_scope, encode_scoped_cursor
    cursor = encode_scoped_cursor(cursor, cursor_scope("reads", user_id="user-abc"))
    _reads_chain(mock_db, with_cursor=True).execute.return_value = MagicMock(data=[])

    resp = c.get(
        "/api/me/reads",
        params={"cursor": cursor},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    or_query = mock_db.table.return_value.select.return_value.eq.return_value.or_
    or_query.assert_called_once()
    filter_expr = or_query.call_args[0][0]
    assert "read_at.lt." in filter_expr
    assert "11111111-1111-1111-1111-111111111111" in filter_expr


def test_list_reads_rejects_malformed_cursor(client):
    c, _ = client
    resp = c.get(
        "/api/me/reads",
        params={"cursor": "not-valid-base64!!"},
        headers={"Authorization": f"Bearer {_token()}"},
    )
    assert resp.status_code == 400


# --- mark unread / mark-all-as-read ------------------------------------------


def test_mark_unread_deletes_the_read_receipt(client):
    c, mock_db = client
    chain = mock_db.table.return_value.delete.return_value.eq.return_value.eq.return_value
    chain.execute.return_value = MagicMock(data=[])

    resp = c.delete(
        "/api/me/articles/11111111-1111-1111-1111-111111111111/read",
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 204
    mock_db.table.assert_any_call("user_article_reads")
    args, _ = mock_db.table.return_value.delete.return_value.eq.call_args_list[0]
    assert args == ("user_id", "user-abc")


def _existing(mock_db, *ids):
    mock_db.table.return_value.select.return_value.in_.return_value.execute.return_value = MagicMock(
        data=[{"id": i} for i in ids])


def test_mark_all_read_with_article_ids_upserts_exactly_those(client):
    c, mock_db = client
    _existing(mock_db, "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222")
    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[])

    resp = c.post(
        "/api/me/reads/mark-all",
        json={
            "article_ids": [
                "11111111-1111-1111-1111-111111111111",
                "22222222-2222-2222-2222-222222222222",
            ]
        },
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    assert resp.json() == {"marked": 2}
    args, kwargs = mock_db.table.return_value.upsert.call_args
    rows = args[0]
    assert len(rows) == 2
    assert all(row["user_id"] == "user-abc" for row in rows)
    assert kwargs["on_conflict"] == "user_id,article_id"
    # The explicit-ids path never needs the scoped RPC.
    mock_db.rpc.assert_not_called()


def test_mark_all_read_with_duplicate_article_ids_dedupes_before_upsert(client):
    """A single upsert with the same article_id twice makes Postgres raise
    "ON CONFLICT DO UPDATE command cannot affect row a second time" — the
    same constraint services/articles.py::upsert_articles already dedupes
    around for feed ingestion. article_ids must be deduped the same way."""
    c, mock_db = client
    _existing(mock_db, "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222")
    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[])

    resp = c.post(
        "/api/me/reads/mark-all",
        json={
            "article_ids": [
                "11111111-1111-1111-1111-111111111111",
                "11111111-1111-1111-1111-111111111111",
                "22222222-2222-2222-2222-222222222222",
            ]
        },
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    assert resp.json() == {"marked": 2}
    args, _ = mock_db.table.return_value.upsert.call_args
    rows = args[0]
    assert len(rows) == 2
    assert {row["article_id"] for row in rows} == {
        "11111111-1111-1111-1111-111111111111",
        "22222222-2222-2222-2222-222222222222",
    }


def test_mark_all_read_skips_articles_deleted_since_the_page_loaded(client):
    """The per-source article cap deletes old rows hourly; one stale id must
    not fail the whole page with a foreign-key 409."""
    c, mock_db = client
    _existing(mock_db, "11111111-1111-1111-1111-111111111111")
    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[])

    resp = c.post(
        "/api/me/reads/mark-all",
        json={"article_ids": ["11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222"]},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    assert resp.json() == {"marked": 1}
    mock_db.table.assert_any_call("articles")
    rows = mock_db.table.return_value.upsert.call_args.args[0]
    assert rows == [{"user_id": "user-abc", "article_id": "11111111-1111-1111-1111-111111111111"}]


def test_mark_all_read_with_only_deleted_articles_writes_nothing(client):
    c, mock_db = client
    _existing(mock_db)

    resp = c.post(
        "/api/me/reads/mark-all",
        json={"article_ids": ["11111111-1111-1111-1111-111111111111"]},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.json() == {"marked": 0}
    mock_db.table.return_value.upsert.assert_not_called()


def test_mark_all_read_with_empty_article_ids_is_a_no_op(client):
    """An explicit `{"article_ids": []}` must mark zero articles, not fall
    through to the unscoped RPC and mark the entire stream read — regression
    for a truthiness check that treated `[]` the same as omitted."""
    c, mock_db = client

    resp = c.post(
        "/api/me/reads/mark-all",
        json={"article_ids": []},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    assert resp.json() == {"marked": 0}
    mock_db.table.return_value.upsert.assert_not_called()
    mock_db.rpc.assert_not_called()


def test_mark_all_read_without_ids_uses_scoped_rpc(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[{"marked": 7}])

    resp = c.post(
        "/api/me/reads/mark-all",
        json={"feed_id": "33333333-3333-3333-3333-333333333333"},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    assert resp.json() == {"marked": 7}
    name, params = mock_db.rpc.call_args[0]
    assert name == "mark_reading_stream_read"
    assert params["p_user_id"] == "user-abc"
    assert params["p_feed_id"] == "33333333-3333-3333-3333-333333333333"
    assert params["p_before"] is None
    # The batch-upsert path never fires when there's no explicit id list.
    mock_db.table.return_value.upsert.assert_not_called()


def test_mark_all_read_without_ids_or_scope_marks_everything(client):
    """No article_ids, no feed_id, no before: an explicit "mark the whole
    stream read" — still routed through the RPC, just with both filters
    left NULL server-side."""
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[{"marked": 42}])

    resp = c.post(
        "/api/me/reads/mark-all",
        json={},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    assert resp.json() == {"marked": 42}
    _, params = mock_db.rpc.call_args[0]
    assert params["p_feed_id"] is None
    assert params["p_before"] is None


def test_mark_all_read_handles_empty_rpc_result(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[])

    resp = c.post(
        "/api/me/reads/mark-all",
        json={},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    assert resp.json() == {"marked": 0}


# --- reading stream -----------------------------------------------------------


def _stream_row(**overrides):
    row = {
        "id": "11111111-1111-1111-1111-111111111111",
        "feed_id": "22222222-2222-2222-2222-222222222222",
        "feed_title": "Some Feed",
        "title": "Some Article",
        "url": "https://example.com/a",
        "summary": "short summary",
        "author": "Jane",
        "published_at": "2026-08-14T10:00:00+00:00",
        "fetched_at": "2026-08-14T10:05:00+00:00",
        "is_read": False,
        "read_at": None,
    }
    row.update(overrides)
    return row


def test_list_stream_returns_next_cursor_on_a_full_page(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[_stream_row()])

    resp = c.get(
        "/api/me/stream",
        params={"limit": 1},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    body = resp.json()
    assert len(body["items"]) == 1
    assert body["items"][0]["feed_title"] == "Some Feed"
    assert body["next_cursor"] is not None


def test_list_stream_omits_next_cursor_on_a_partial_page(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[_stream_row()])

    resp = c.get(
        "/api/me/stream",
        params={"limit": 30},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    assert resp.json()["next_cursor"] is None


def test_list_stream_rejects_malformed_cursor(client):
    c, _ = client
    resp = c.get(
        "/api/me/stream",
        params={"cursor": "not-valid-base64!!"},
        headers={"Authorization": f"Bearer {_token()}"},
    )
    assert resp.status_code == 400


def test_list_stream_passes_feed_and_unread_filters_to_rpc(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[])

    resp = c.get(
        "/api/me/stream",
        params={
            "feed_id": "22222222-2222-2222-2222-222222222222",
            "unread_only": "true",
        },
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    name, params = mock_db.rpc.call_args[0]
    assert name == "list_reading_publications"
    assert params["p_feed_id"] == "22222222-2222-2222-2222-222222222222"
    assert params["p_unread_only"] is True
    assert params["p_user_id"] == "user-abc"


def test_list_stream_decodes_cursor_into_rpc_params(client):
    c, mock_db = client
    cursor = base64.urlsafe_b64encode(
        b"2026-08-14T10:00:00+00:00|11111111-1111-1111-1111-111111111111"
    ).decode()
    from utils import cursor_scope, encode_scoped_cursor
    cursor = encode_scoped_cursor(cursor, cursor_scope("stream", user_id="user-abc", feed_id=None, unread_only=False))
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[])

    resp = c.get(
        "/api/me/stream",
        params={"cursor": cursor},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    _, params = mock_db.rpc.call_args[0]
    assert params["p_cursor_sort_at"] == "2026-08-14T10:00:00+00:00"
    assert params["p_cursor_id"] == "11111111-1111-1111-1111-111111111111"


def test_stream_unread_counts_sums_total(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(
        data=[
            {"feed_id": "22222222-2222-2222-2222-222222222222", "feed_title": "A", "unread_count": 3},
            {"feed_id": "33333333-3333-3333-3333-333333333333", "feed_title": "B", "unread_count": 0},
        ]
    )

    resp = c.get(
        "/api/me/stream/unread-counts",
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    body = resp.json()
    assert body["total_unread"] == 3
    assert len(body["feeds"]) == 2
    name, params = mock_db.rpc.call_args[0]
    assert name == "reading_stream_unread_counts"
    assert params == {"p_user_id": "user-abc"}


def test_list_stream_passes_folder_filter_to_rpc(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[])

    resp = c.get(
        "/api/me/stream",
        params={"folder_id": "44444444-4444-4444-4444-444444444444"},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    name, params = mock_db.rpc.call_args[0]
    assert name == "list_reading_publications_by_folder"
    assert params["p_folder_id"] == "44444444-4444-4444-4444-444444444444"
    assert params["p_unfiled"] is False
    assert params["p_user_id"] == "user-abc"


def test_list_stream_passes_unfiled_filter_to_rpc(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[])

    resp = c.get(
        "/api/me/stream",
        params={"unfiled": "true"},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    name, params = mock_db.rpc.call_args[0]
    assert name == "list_reading_publications_by_folder"
    assert params["p_folder_id"] is None
    assert params["p_unfiled"] is True


def test_list_stream_rejects_folder_and_unfiled_together(client):
    c, mock_db = client
    resp = c.get(
        "/api/me/stream",
        params={"folder_id": "44444444-4444-4444-4444-444444444444", "unfiled": "true"},
        headers={"Authorization": f"Bearer {_token()}"},
    )
    assert resp.status_code == 422
    mock_db.rpc.assert_not_called()


def test_list_stream_cursor_is_bound_to_its_folder(client):
    """A cursor minted for one folder can't page another folder's stream,
    and an unfiltered cursor keeps working unchanged."""
    c, mock_db = client
    from utils import cursor_scope, encode_scoped_cursor
    position = base64.urlsafe_b64encode(
        b"2026-08-14T10:00:00+00:00|11111111-1111-1111-1111-111111111111"
    ).decode()
    folder = "44444444-4444-4444-4444-444444444444"
    cursor = encode_scoped_cursor(position, cursor_scope(
        "stream", user_id="user-abc", feed_id=None, unread_only=False, folder_id=folder))
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[])

    other = c.get(
        "/api/me/stream",
        params={"cursor": cursor, "folder_id": "55555555-5555-5555-5555-555555555555"},
        headers={"Authorization": f"Bearer {_token()}"},
    )
    same = c.get(
        "/api/me/stream",
        params={"cursor": cursor, "folder_id": folder},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert other.status_code == 400
    assert same.status_code == 200


def test_mark_all_read_passes_folder_scope_to_rpc(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[{"marked": 2}])

    resp = c.post(
        "/api/me/reads/mark-all",
        json={"folder_id": "44444444-4444-4444-4444-444444444444"},
        headers={"Authorization": f"Bearer {_token()}"},
    )

    assert resp.status_code == 200
    name, params = mock_db.rpc.call_args[0]
    assert name == "mark_reading_stream_read_by_folder"
    assert params["p_folder_id"] == "44444444-4444-4444-4444-444444444444"
    assert params["p_unfiled"] is False
    assert params["p_feed_id"] is None
    assert params["p_user_id"] == "user-abc"


def test_mark_all_read_rejects_folder_and_unfiled_together(client):
    c, mock_db = client
    resp = c.post(
        "/api/me/reads/mark-all",
        json={"folder_id": "44444444-4444-4444-4444-444444444444", "unfiled": True},
        headers={"Authorization": f"Bearer {_token()}"},
    )
    assert resp.status_code == 422
    mock_db.rpc.assert_not_called()


def test_stream_unread_counts_carries_folder(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(
        data=[
            {"feed_id": "22222222-2222-2222-2222-222222222222", "feed_title": "A", "unread_count": 3},
            {"feed_id": "33333333-3333-3333-3333-333333333333", "feed_title": "B", "unread_count": 1},
        ]
    )
    folders_query = mock_db.table.return_value.select.return_value.eq.return_value
    folders_query.execute.return_value = MagicMock(data=[
        {"feed_id": "22222222-2222-2222-2222-222222222222", "folder_id": "44444444-4444-4444-4444-444444444444"},
        {"feed_id": "33333333-3333-3333-3333-333333333333", "folder_id": None},
    ])

    resp = c.get("/api/me/stream/unread-counts", headers={"Authorization": f"Bearer {_token()}"})

    assert resp.status_code == 200
    feeds = resp.json()["feeds"]
    assert feeds[0]["folder_id"] == "44444444-4444-4444-4444-444444444444"
    assert feeds[1]["folder_id"] is None
    mock_db.table.assert_called_with("user_feeds")
    mock_db.table.return_value.select.return_value.eq.assert_called_with("user_id", "user-abc")


def test_duplicate_feeds_classifies_mirror_and_subset(client):
    c, mock_db = client
    a, b, cat = ("22222222-2222-2222-2222-222222222222", "33333333-3333-3333-3333-333333333333",
                 "44444444-4444-4444-4444-444444444444")
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[
        {"feed_id": a, "other_feed_id": b, "shared": 90, "sample": 100, "other_sample": 95},
        {"feed_id": a, "other_feed_id": cat, "shared": 20, "sample": 100, "other_sample": 22},
    ])

    resp = c.get("/api/me/duplicate-feeds", headers={"Authorization": f"Bearer {_token()}"})

    assert resp.status_code == 200
    assert [p["kind"] for p in resp.json()] == ["mirror", "subset"]
    name, params = mock_db.rpc.call_args[0]
    assert name == "list_duplicate_subscriptions"
    assert set(params) == {"p_user_id"}


def test_duplicate_feeds_requires_auth(client):
    c, _ = client
    assert c.get("/api/me/duplicate-feeds").status_code == 401


def test_remove_read_bookmarks_pages_the_scan_and_deletes_only_read_ones(client, monkeypatch):
    import routers.me as me_router
    monkeypatch.setattr(me_router, "_BOOKMARK_SCAN_PAGE", 2)
    monkeypatch.setattr(me_router, "_BOOKMARK_ID_CHUNK", 2)
    c, mock_db = client
    headers = {"Authorization": f"Bearer {_token()}"}
    ids = [f"0000000{i}-0000-0000-0000-000000000000" for i in range(3)]
    scan = mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.order.return_value.range
    scan.return_value.execute.side_effect = [
        MagicMock(data=[{"article_id": ids[0]}, {"article_id": ids[1]}]),
        MagicMock(data=[{"article_id": ids[2]}]),
    ]
    reads = mock_db.table.return_value.select.return_value.eq.return_value.in_
    reads.return_value.execute.side_effect = [
        MagicMock(data=[{"article_id": ids[1]}]),
        MagicMock(data=[]),
    ]
    resp = c.post("/api/me/bookmarks/remove-read", headers=headers)
    assert resp.status_code == 200
    assert resp.json() == {"removed": 1}
    assert [call.args for call in scan.call_args_list] == [(0, 1), (2, 3)]
    deletes = mock_db.table.return_value.delete.return_value.eq.return_value.eq.return_value.in_
    assert [call.args for call in deletes.call_args_list] == [("article_id", [ids[1]])]
    assert c.post("/api/me/bookmarks/remove-read?bookmark_type=x", headers=headers).status_code == 400
