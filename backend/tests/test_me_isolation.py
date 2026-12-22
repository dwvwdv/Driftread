"""Cross-user data isolation for every /me/* endpoint (TODO.md 技術與可靠性優化
"為登入後的 user-scoped API 加上跨使用者資料隔離測試").

None of these tables are protected by RLS against this backend's own queries —
the service_role client bypasses RLS entirely (see docs/FEATURES.md #5 and
TODO.md Phase 0's "使用者隔離目前仍全靠應用層手動加 user_id 條件"). The only
thing standing between one user and another user's subscriptions, read state,
bookmarks, recommendation feedback or preferences is every handler in
routers/me.py (and
routers/opml.py's export) remembering to filter by `user.id` taken from the
verified JWT — never a client-supplied value, and never stale state left over
from a previous request.

Each test below calls the same endpoint twice against a shared mock_db, once
per user, and asserts the id threaded into the Supabase call is that
request's own authenticated user and differs between the two calls. A
regression that hardcodes a user id, reuses one across requests, or reads it
from the wrong place would make one of these calls silently look like the
other user, and none of the single-user tests in test_me.py would catch it.

Covers all of routers/me.py plus routers/opml.py (both import and export).
"""
from __future__ import annotations
import os
import time
from unittest.mock import MagicMock, patch

import jwt

from rss_parser import ParsedFeed

os.environ.setdefault("SUPABASE_JWT_SECRET", "test-jwt-secret-please-change-and-make-32-bytes-long")

USER_A = "user-aaaaaaaa"
USER_B = "user-bbbbbbbb"

FEED_ID = "11111111-1111-1111-1111-111111111111"
ARTICLE_ID = "22222222-2222-2222-2222-222222222222"


def _token(sub: str) -> str:
    return jwt.encode(
        {
            "sub": sub,
            "aud": "authenticated",
            "is_anonymous": False,
            "exp": int(time.time()) + 3600,
        },
        os.environ["SUPABASE_JWT_SECRET"],
        algorithm="HS256",
    )


def _auth(sub: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {_token(sub)}"}


def _assert_isolated(call_args_list, *, index: int = 1) -> None:
    """Both calls happened, and the user id argument differs between them —
    the two prerequisites for "each request only ever touched its own
    caller's row", i.e. the exact filter value at `index` in each call's
    positional args. Default index 1 matches `.eq("user_id", <value>)` —
    index 0 is the column name literal, not the id."""
    assert len(call_args_list) == 2
    user_ids = [c[0][index] for c in call_args_list]
    if index == 0:  # an insert payload: the id is its user_id field
        user_ids = [row["user_id"] for row in user_ids]
    assert user_ids == [USER_A, USER_B]


# --- Subscriptions -------------------------------------------------------


def test_list_subscriptions_scoped_per_user(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value = MagicMock(data=[])

    r1 = c.get("/api/me/feeds", headers=_auth(USER_A))
    r2 = c.get("/api/me/feeds", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200

    _assert_isolated(mock_db.table.return_value.select.return_value.eq.call_args_list)


def test_subscribe_writes_calling_users_id(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[{"id": FEED_ID}]
    )
    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[])

    r1 = c.post(f"/api/me/feeds/{FEED_ID}", headers=_auth(USER_A))
    r2 = c.post(f"/api/me/feeds/{FEED_ID}", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 204

    upserted = [c_[0][0]["user_id"] for c_ in mock_db.table.return_value.upsert.call_args_list]
    assert upserted == [USER_A, USER_B]


def test_unsubscribe_scoped_per_user(client):
    c, mock_db = client
    mock_db.table.return_value.delete.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[]
    )

    r1 = c.delete(f"/api/me/feeds/{FEED_ID}", headers=_auth(USER_A))
    r2 = c.delete(f"/api/me/feeds/{FEED_ID}", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 204

    _assert_isolated(mock_db.table.return_value.delete.return_value.eq.call_args_list)


def test_update_subscription_scoped_per_user(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.maybe_single.return_value.execute.return_value = MagicMock(
        data={"feed_id": FEED_ID}
    )
    mock_db.table.return_value.update.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[]
    )

    r1 = c.patch(f"/api/me/feeds/{FEED_ID}", json={"custom_title": "A"}, headers=_auth(USER_A))
    r2 = c.patch(f"/api/me/feeds/{FEED_ID}", json={"custom_title": "B"}, headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 204

    _assert_isolated(mock_db.table.return_value.update.return_value.eq.call_args_list)


# --- Read receipts ---------------------------------------------------------


def test_mark_read_writes_calling_users_id(client):
    c, mock_db = client
    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[])

    r1 = c.post(f"/api/me/articles/{ARTICLE_ID}/read", headers=_auth(USER_A))
    r2 = c.post(f"/api/me/articles/{ARTICLE_ID}/read", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 204

    upserted = [c_[0][0]["user_id"] for c_ in mock_db.table.return_value.upsert.call_args_list]
    assert upserted == [USER_A, USER_B]


def test_mark_unread_scoped_per_user(client):
    c, mock_db = client
    mock_db.table.return_value.delete.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[]
    )

    r1 = c.delete(f"/api/me/articles/{ARTICLE_ID}/read", headers=_auth(USER_A))
    r2 = c.delete(f"/api/me/articles/{ARTICLE_ID}/read", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 204

    _assert_isolated(mock_db.table.return_value.delete.return_value.eq.call_args_list)


def test_list_reads_scoped_per_user(client):
    c, mock_db = client
    chain = mock_db.table.return_value.select.return_value.eq.return_value
    chain.order.return_value.order.return_value.limit.return_value.execute.return_value = MagicMock(data=[])

    r1 = c.get("/api/me/reads", headers=_auth(USER_A))
    r2 = c.get("/api/me/reads", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200

    _assert_isolated(mock_db.table.return_value.select.return_value.eq.call_args_list)


def test_mark_all_read_explicit_ids_write_calling_users_id(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.in_.return_value.execute.return_value = MagicMock(
        data=[{"id": ARTICLE_ID}])
    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[])

    r1 = c.post(
        "/api/me/reads/mark-all",
        json={"article_ids": [ARTICLE_ID]},
        headers=_auth(USER_A),
    )
    r2 = c.post(
        "/api/me/reads/mark-all",
        json={"article_ids": [ARTICLE_ID]},
        headers=_auth(USER_B),
    )
    assert r1.status_code == r2.status_code == 200

    rows = [c_[0][0] for c_ in mock_db.table.return_value.upsert.call_args_list]
    assert [row[0]["user_id"] for row in rows] == [USER_A, USER_B]


def test_mark_all_read_scoped_uses_calling_users_id(client):
    """No article_ids -> the server-computed-scope path, which goes through
    the mark_reading_stream_read RPC instead of a table upsert."""
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[{"marked": 0}])

    r1 = c.post("/api/me/reads/mark-all", json={}, headers=_auth(USER_A))
    r2 = c.post("/api/me/reads/mark-all", json={}, headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200

    rpc_calls = [c_ for c_ in mock_db.rpc.call_args_list if c_[0][0] == "mark_reading_stream_read"]
    assert [c_[0][1]["p_user_id"] for c_ in rpc_calls] == [USER_A, USER_B]


# --- Reading stream ---------------------------------------------------------


def test_stream_scoped_per_user(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[])

    r1 = c.get("/api/me/stream", headers=_auth(USER_A))
    r2 = c.get("/api/me/stream", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200

    rpc_calls = [c_ for c_ in mock_db.rpc.call_args_list if c_[0][0] == "list_reading_publications"]
    assert [c_[0][1]["p_user_id"] for c_ in rpc_calls] == [USER_A, USER_B]


def test_stream_unread_counts_scoped_per_user(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[])

    r1 = c.get("/api/me/stream/unread-counts", headers=_auth(USER_A))
    r2 = c.get("/api/me/stream/unread-counts", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200

    rpc_calls = [
        c_ for c_ in mock_db.rpc.call_args_list if c_[0][0] == "reading_stream_unread_counts"
    ]
    assert [c_[0][1]["p_user_id"] for c_ in rpc_calls] == [USER_A, USER_B]
    # The per-subscription folder lookup reads only the caller's own rows.
    _assert_isolated(mock_db.table.return_value.select.return_value.eq.call_args_list)


def test_stream_folder_filter_scoped_per_user(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[])
    folder = "44444444-4444-4444-4444-444444444444"

    r1 = c.get("/api/me/stream", params={"folder_id": folder}, headers=_auth(USER_A))
    r2 = c.get("/api/me/stream", params={"folder_id": folder}, headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200

    rpc_calls = [c_ for c_ in mock_db.rpc.call_args_list if c_[0][0] == "list_reading_publications_by_folder"]
    assert [(c_[0][1]["p_user_id"], c_[0][1]["p_folder_id"]) for c_ in rpc_calls] == [
        (USER_A, folder), (USER_B, folder)]


def test_duplicate_feeds_scoped_per_user(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[])

    r1 = c.get("/api/me/duplicate-feeds", headers=_auth(USER_A))
    r2 = c.get("/api/me/duplicate-feeds", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200

    rpc_calls = [c_ for c_ in mock_db.rpc.call_args_list if c_[0][0] == "list_duplicate_subscriptions"]
    assert [c_[0][1]["p_user_id"] for c_ in rpc_calls] == [USER_A, USER_B]


def test_mute_keywords_scoped_per_user(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.order.return_value.execute.return_value = MagicMock(data=[])
    mock_db.table.return_value.insert.return_value.execute.return_value = MagicMock(
        data=[{"id": "55555555-5555-5555-5555-555555555555", "keyword": "x", "created_at": None}])

    assert c.get("/api/me/mute-keywords", headers=_auth(USER_A)).status_code == 200
    assert c.get("/api/me/mute-keywords", headers=_auth(USER_B)).status_code == 200
    _assert_isolated(mock_db.table.return_value.select.return_value.eq.call_args_list)

    c.post("/api/me/mute-keywords", json={"keyword": "x"}, headers=_auth(USER_A))
    c.post("/api/me/mute-keywords", json={"keyword": "x"}, headers=_auth(USER_B))
    assert [call[0][0]["user_id"] for call in mock_db.table.return_value.insert.call_args_list] == [USER_A, USER_B]

    kid = "55555555-5555-5555-5555-555555555555"
    c.delete(f"/api/me/mute-keywords/{kid}", headers=_auth(USER_A))
    c.delete(f"/api/me/mute-keywords/{kid}", headers=_auth(USER_B))
    _assert_isolated(mock_db.table.return_value.delete.return_value.eq.call_args_list)


# --- Bookmarks ---------------------------------------------------------------


def test_list_bookmarks_scoped_per_user(client):
    c, mock_db = client
    mock_db.rpc.return_value.limit.return_value.execute.return_value = MagicMock(data=[])
    r1 = c.get("/api/me/bookmarks", headers=_auth(USER_A))
    r2 = c.get("/api/me/bookmarks", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200
    calls = mock_db.rpc.call_args_list
    assert [call.args[0] for call in calls] == ["list_bookmark_publications"] * 2
    assert [call.args[1]["p_user_id"] for call in calls] == [USER_A, USER_B]


def test_bookmark_page_scoped_per_user(client):
    c, mock_db = client
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[])
    r1 = c.get("/api/me/bookmarks/page", headers=_auth(USER_A))
    r2 = c.get("/api/me/bookmarks/page", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200
    calls = mock_db.rpc.call_args_list
    assert [call.args[0] for call in calls] == ["list_bookmark_publications_page"] * 2
    assert [call.args[1]["p_user_id"] for call in calls] == [USER_A, USER_B]


def test_bookmark_page_read_state_is_the_callers_own(client):
    c, mock_db = client
    row = {
        "id": ARTICLE_ID, "feed_id": "11111111-1111-1111-1111-111111111111", "title": "t",
        "url": "https://example.com/a", "summary": None, "author": None, "published_at": None,
        "fetched_at": "2026-12-01T00:00:00+00:00", "bookmarked_at": "2026-12-02T00:00:00+00:00",
    }
    mock_db.rpc.return_value.execute.return_value = MagicMock(data=[row])
    select = mock_db.table.return_value.select.return_value
    select.in_.return_value.execute.return_value = MagicMock(data=[])
    select.eq.return_value.in_.return_value.execute.return_value = MagicMock(data=[{"article_id": ARTICLE_ID}])
    r1 = c.get("/api/me/bookmarks/page", headers=_auth(USER_A))
    r2 = c.get("/api/me/bookmarks/page", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200
    assert r1.json()["items"][0]["is_read"] is True
    _assert_isolated(select.eq.call_args_list)


def test_remove_read_bookmarks_touches_only_the_callers_rows(client):
    c, mock_db = client
    select = mock_db.table.return_value.select.return_value
    select.eq.return_value.eq.return_value.order.return_value.range.return_value.execute.return_value = MagicMock(
        data=[{"article_id": ARTICLE_ID}])
    select.eq.return_value.in_.return_value.execute.return_value = MagicMock(data=[{"article_id": ARTICLE_ID}])
    r1 = c.post("/api/me/bookmarks/remove-read", headers=_auth(USER_A))
    r2 = c.post("/api/me/bookmarks/remove-read", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200
    assert r1.json() == {"removed": 1}
    # Each request's bookmark scan, read lookup and delete name its own caller.
    assert [call.args for call in select.eq.call_args_list] == [
        ("user_id", USER_A), ("user_id", USER_A), ("user_id", USER_B), ("user_id", USER_B)]
    _assert_isolated(mock_db.table.return_value.delete.return_value.eq.call_args_list)


def test_bookmark_lookup_scoped_per_user(client):
    c, mock_db = client
    select = mock_db.table.return_value.select.return_value
    select.eq.return_value.in_.return_value.execute.return_value = MagicMock(data=[])
    body = {"article_ids": [ARTICLE_ID]}
    r1 = c.post("/api/me/bookmarks/lookup", json=body, headers=_auth(USER_A))
    r2 = c.post("/api/me/bookmarks/lookup", json=body, headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200
    _assert_isolated(select.eq.call_args_list)


def test_bookmark_state_scoped_per_user(client):
    c, mock_db = client
    select = mock_db.table.return_value.select.return_value
    select.eq.return_value.eq.return_value.execute.return_value = MagicMock(data=[])

    r1 = c.get(f"/api/me/articles/{ARTICLE_ID}/bookmarks", headers=_auth(USER_A))
    r2 = c.get(f"/api/me/articles/{ARTICLE_ID}/bookmarks", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200

    _assert_isolated(select.eq.call_args_list)


def test_add_bookmark_writes_calling_users_id(client):
    c, mock_db = client
    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[])

    body = {"article_id": ARTICLE_ID, "bookmark_type": "favorite"}
    r1 = c.post("/api/me/bookmarks", json=body, headers=_auth(USER_A))
    r2 = c.post("/api/me/bookmarks", json=body, headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 204

    upserted = [c_[0][0]["user_id"] for c_ in mock_db.table.return_value.upsert.call_args_list]
    assert upserted == [USER_A, USER_B]


def test_remove_bookmark_scoped_per_user(client):
    c, mock_db = client
    chain = mock_db.table.return_value.delete.return_value.eq.return_value.eq.return_value
    chain.eq.return_value.execute.return_value = MagicMock(data=[])

    r1 = c.delete(f"/api/me/bookmarks/{ARTICLE_ID}", headers=_auth(USER_A))
    r2 = c.delete(f"/api/me/bookmarks/{ARTICLE_ID}", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 204

    _assert_isolated(mock_db.table.return_value.delete.return_value.eq.call_args_list)


# --- Recommendation feedback --------------------------------------------------


def test_list_feed_feedback_scoped_per_user(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value = MagicMock(data=[])

    r1 = c.get("/api/me/feed-feedback", headers=_auth(USER_A))
    r2 = c.get("/api/me/feed-feedback", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200

    _assert_isolated(mock_db.table.return_value.select.return_value.eq.call_args_list)


def test_set_feed_feedback_writes_calling_users_id(client):
    c, mock_db = client
    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[])

    body = {"feedback_type": "liked"}
    r1 = c.put(f"/api/me/feed-feedback/{FEED_ID}", json=body, headers=_auth(USER_A))
    r2 = c.put(f"/api/me/feed-feedback/{FEED_ID}", json=body, headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 204

    upserted = [c_[0][0]["user_id"] for c_ in mock_db.table.return_value.upsert.call_args_list]
    assert upserted == [USER_A, USER_B]


def test_clear_feed_feedback_scoped_per_user(client):
    c, mock_db = client
    chain = mock_db.table.return_value.delete.return_value.eq.return_value
    chain.eq.return_value.execute.return_value = MagicMock(data=[])

    r1 = c.delete(f"/api/me/feed-feedback/{FEED_ID}", headers=_auth(USER_A))
    r2 = c.delete(f"/api/me/feed-feedback/{FEED_ID}", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 204

    _assert_isolated(mock_db.table.return_value.delete.return_value.eq.call_args_list)


# --- Preferences -------------------------------------------------------------


def test_get_preferences_scoped_per_user(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value = MagicMock(data=[])

    r1 = c.get("/api/me/preferences", headers=_auth(USER_A))
    r2 = c.get("/api/me/preferences", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200

    _assert_isolated(mock_db.table.return_value.select.return_value.eq.call_args_list)


def test_update_preferences_writes_calling_users_id(client):
    c, mock_db = client
    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[])

    body = {"preferred_categories": ["tech"], "preferred_languages": ["en"]}
    r1 = c.put("/api/me/preferences", json=body, headers=_auth(USER_A))
    r2 = c.put("/api/me/preferences", json=body, headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200

    upserted = [c_[0][0]["user_id"] for c_ in mock_db.table.return_value.upsert.call_args_list]
    assert upserted == [USER_A, USER_B]


# --- OPML import/export -------------------------------------------------------


def test_export_opml_scoped_per_user(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value = MagicMock(data=[])

    r1 = c.get("/api/me/export/opml", headers=_auth(USER_A))
    r2 = c.get("/api/me/export/opml", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200

    # Two user-scoped reads per export: subscriptions, then folders.
    calls = mock_db.table.return_value.select.return_value.eq.call_args_list
    assert [c[0] for c in calls] == [("user_id", USER_A)] * 2 + [("user_id", USER_B)] * 2


# --- Folders -------------------------------------------------------------

FOLDER_ID = "55555555-5555-5555-5555-555555555555"


def test_list_folders_scoped_per_user(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.order.return_value.order.return_value.execute.return_value = MagicMock(data=[])

    r1 = c.get("/api/me/folders", headers=_auth(USER_A))
    r2 = c.get("/api/me/folders", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200

    _assert_isolated(mock_db.table.return_value.select.return_value.eq.call_args_list)


def test_create_folder_writes_calling_users_id(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.order.return_value.order.return_value.execute.return_value = MagicMock(data=[])
    mock_db.table.return_value.insert.return_value.execute.return_value = MagicMock(
        data=[{"id": FOLDER_ID, "name": "Tech", "position": 0}])

    r1 = c.post("/api/me/folders", json={"name": "Tech"}, headers=_auth(USER_A))
    r2 = c.post("/api/me/folders", json={"name": "Tech"}, headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 201

    _assert_isolated(mock_db.table.return_value.insert.call_args_list, index=0)


def test_delete_folder_scoped_per_user(client):
    c, mock_db = client
    r1 = c.delete(f"/api/me/folders/{FOLDER_ID}", headers=_auth(USER_A))
    r2 = c.delete(f"/api/me/folders/{FOLDER_ID}", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 204

    _assert_isolated(mock_db.table.return_value.delete.return_value.eq.call_args_list)


def test_import_opml_subscribes_with_calling_users_id(client):
    """The one /me/* endpoint left out of the isolation batch above (see the
    module docstring) — it needs the external fetch path (validate_fetch_url,
    fetch_and_parse) mocked out rather than just the DB, since a successful
    import has to get past both before it ever writes to user_feeds."""
    c, mock_db = client
    feed_id_a = "33333333-3333-3333-3333-333333333333"
    feed_id_b = "44444444-4444-4444-4444-444444444444"
    # Two calls per import (feeds upsert, then user_feeds upsert), in that
    # order, once per request — both land on the same mock_db.table.upsert
    # mock regardless of which table name was passed.
    mock_db.table.return_value.upsert.return_value.execute.side_effect = [
        MagicMock(data=[{"id": feed_id_a}]),
        MagicMock(data=[{"user_id": USER_A, "feed_id": feed_id_a}]),
        MagicMock(data=[{"id": feed_id_b}]),
        MagicMock(data=[{"user_id": USER_B, "feed_id": feed_id_b}]),
    ]

    opml_body = b'<opml version="2.0"><body><outline text="f" xmlUrl="https://example.com/rss"/></body></opml>'
    parsed = ParsedFeed(title="Example", url="https://example.com/rss")

    async def fake_validate_fetch_url(url, **kw):
        return url

    async def fake_fetch_and_parse(url):
        return parsed

    with patch("routers.opml.validate_fetch_url", new=fake_validate_fetch_url), patch(
        "routers.opml.fetch_and_parse", new=fake_fetch_and_parse
    ):
        r1 = c.post(
            "/api/me/import/opml",
            headers=_auth(USER_A),
            files={"file": ("feeds.opml", opml_body, "text/x-opml")},
        )
        r2 = c.post(
            "/api/me/import/opml",
            headers=_auth(USER_B),
            files={"file": ("feeds.opml", opml_body, "text/x-opml")},
        )

    assert r1.status_code == r2.status_code == 200
    assert r1.json()["subscribed"] == 1
    assert r2.json()["subscribed"] == 1

    user_feeds_writes = [
        c_[0][0] for c_ in mock_db.table.return_value.upsert.call_args_list if "user_id" in c_[0][0]
    ]
    assert [row["user_id"] for row in user_feeds_writes] == [USER_A, USER_B]


# --- Daily digest ------------------------------------------------------------


def test_digest_read_state_scoped_per_user(client):
    c, mock_db = client
    select = mock_db.table.return_value.select.return_value
    select.eq.return_value.in_.return_value.execute.return_value = MagicMock(data=[])
    with patch("services.consumption.publications", return_value=[{"id": ARTICLE_ID}]):
        r1 = c.get("/api/me/digest", headers=_auth(USER_A))
        r2 = c.get("/api/me/digest", headers=_auth(USER_B))
    assert r1.status_code == r2.status_code == 200
    _assert_isolated(select.eq.call_args_list)
