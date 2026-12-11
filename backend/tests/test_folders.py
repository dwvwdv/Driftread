"""/me/folders, PATCH /me/feeds folder_id, and OPML folders (migration
20261211010000_user_folders.sql). Each table gets its own mock so a query
on user_folders can't be confused with one on user_feeds."""
from __future__ import annotations
import os
import time
import xml.etree.ElementTree as ET
from unittest.mock import MagicMock, patch

import jwt

os.environ.setdefault("SUPABASE_JWT_SECRET", "test-jwt-secret-please-change-and-make-32-bytes-long")

USER = "user-abc"
F1 = "11111111-1111-1111-1111-111111111111"
F2 = "22222222-2222-2222-2222-222222222222"
FEED = "33333333-3333-3333-3333-333333333333"


def _auth() -> dict[str, str]:
    token = jwt.encode(
        {"sub": USER, "aud": "authenticated", "is_anonymous": False, "exp": int(time.time()) + 3600},
        os.environ["SUPABASE_JWT_SECRET"], algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


def _tables(mock_db, folders=(), subs=()):
    tables = {name: MagicMock(name=name) for name in ("user_folders", "user_feeds", "feeds")}
    mock_db.table.side_effect = lambda name: tables[name]
    listing = tables["user_folders"].select.return_value.eq.return_value
    listing.order.return_value.order.return_value.execute.return_value = MagicMock(data=list(folders))
    tables["user_feeds"].select.return_value.eq.return_value.execute.return_value = MagicMock(data=list(subs))
    return tables


def _folder(fid, name, position):
    return {"id": fid, "name": name, "position": position, "created_at": None}


# --- /me/folders ---------------------------------------------------------------

def test_list_folders_in_order(client):
    c, mock_db = client
    _tables(mock_db, [_folder(F1, "Tech", 0), _folder(F2, "News", 1)])
    resp = c.get("/api/me/folders", headers=_auth())
    assert resp.status_code == 200
    assert [f["name"] for f in resp.json()] == ["Tech", "News"]


def test_create_folder_normalizes_name_and_appends(client):
    c, mock_db = client
    tables = _tables(mock_db, [_folder(F1, "Tech", 4)])
    tables["user_folders"].insert.return_value.execute.return_value = MagicMock(
        data=[_folder(F2, "Long reads", 5)])
    resp = c.post("/api/me/folders", json={"name": "  Long   reads "}, headers=_auth())
    assert resp.status_code == 201
    tables["user_folders"].insert.assert_called_once_with(
        {"user_id": USER, "name": "Long reads", "position": 5})


def test_create_folder_rejects_duplicate_name_ignoring_case(client):
    c, mock_db = client
    tables = _tables(mock_db, [_folder(F1, "Tech", 0)])
    resp = c.post("/api/me/folders", json={"name": " TECH"}, headers=_auth())
    assert resp.status_code == 409
    tables["user_folders"].insert.assert_not_called()


def test_create_folder_rejects_blank_and_over_limit(client):
    c, mock_db = client
    tables = _tables(mock_db, [_folder(f"f{i}", f"n{i}", i) for i in range(100)])
    assert c.post("/api/me/folders", json={"name": "   "}, headers=_auth()).status_code == 422
    assert c.post("/api/me/folders", json={"name": "one more"}, headers=_auth()).status_code == 400
    tables["user_folders"].insert.assert_not_called()


def test_rename_folder(client):
    c, mock_db = client
    tables = _tables(mock_db, [_folder(F1, "Tech", 0), _folder(F2, "News", 1)])
    tables["user_folders"].select.return_value.eq.return_value.eq.return_value.maybe_single.return_value \
        .execute.return_value = MagicMock(data=_folder(F1, "Tech", 0))
    resp = c.patch(f"/api/me/folders/{F1}", json={"name": "Science"}, headers=_auth())
    assert resp.status_code == 200 and resp.json()["name"] == "Science"
    tables["user_folders"].update.assert_called_once_with({"name": "Science"}, returning="minimal")
    # Renaming to another folder's name is refused.
    assert c.patch(f"/api/me/folders/{F1}", json={"name": "news"}, headers=_auth()).status_code == 409


def test_rename_missing_folder_is_404(client):
    c, mock_db = client
    tables = _tables(mock_db)
    tables["user_folders"].select.return_value.eq.return_value.eq.return_value.maybe_single.return_value \
        .execute.return_value = None
    assert c.patch(f"/api/me/folders/{F1}", json={"name": "X"}, headers=_auth()).status_code == 404


def test_reorder_requires_the_whole_list(client):
    c, mock_db = client
    tables = _tables(mock_db, [_folder(F1, "A", 0), _folder(F2, "B", 1)])
    for ids in ([F1], [F1, F1], [F1, FEED]):
        resp = c.put("/api/me/folders/order", json={"folder_ids": ids}, headers=_auth())
        assert resp.status_code == 400
    tables["user_folders"].update.assert_not_called()

    resp = c.put("/api/me/folders/order", json={"folder_ids": [F2, F1]}, headers=_auth())
    assert resp.status_code == 200
    assert [(f["id"], f["position"]) for f in resp.json()] == [(F2, 0), (F1, 1)]
    assert tables["user_folders"].update.call_count == 2


def test_delete_folder(client):
    c, mock_db = client
    tables = _tables(mock_db)
    assert c.delete(f"/api/me/folders/{F1}", headers=_auth()).status_code == 204
    tables["user_folders"].delete.return_value.eq.assert_called_once_with("user_id", USER)


# --- PATCH /me/feeds/{feed_id} folder_id --------------------------------------

def _subscribed(tables):
    tables["feeds"].select.return_value.eq.return_value.eq.return_value.maybe_single.return_value \
        .execute.return_value = MagicMock(data={"id": FEED})
    tables["user_feeds"].select.return_value.eq.return_value.eq.return_value.maybe_single.return_value \
        .execute.return_value = MagicMock(data={"feed_id": FEED})


def test_move_subscription_into_own_folder(client):
    c, mock_db = client
    tables = _tables(mock_db)
    _subscribed(tables)
    tables["user_folders"].select.return_value.eq.return_value.eq.return_value.maybe_single.return_value \
        .execute.return_value = MagicMock(data={"id": F1})
    with patch("routers.me.require_readable_source"):
        resp = c.patch(f"/api/me/feeds/{FEED}", json={"folder_id": F1}, headers=_auth())
    assert resp.status_code == 204
    tables["user_feeds"].update.assert_called_once_with({"folder_id": F1}, returning="minimal")


def test_move_subscription_to_unknown_folder_is_404(client):
    c, mock_db = client
    tables = _tables(mock_db)
    _subscribed(tables)
    tables["user_folders"].select.return_value.eq.return_value.eq.return_value.maybe_single.return_value \
        .execute.return_value = None
    with patch("routers.me.require_readable_source"):
        resp = c.patch(f"/api/me/feeds/{FEED}", json={"folder_id": F1}, headers=_auth())
    assert resp.status_code == 404
    tables["user_feeds"].update.assert_not_called()


def test_null_folder_moves_back_to_unfiled_and_leaves_other_fields(client):
    c, mock_db = client
    tables = _tables(mock_db)
    _subscribed(tables)
    with patch("routers.me.require_readable_source"):
        resp = c.patch(f"/api/me/feeds/{FEED}", json={"folder_id": None}, headers=_auth())
    assert resp.status_code == 204
    tables["user_feeds"].update.assert_called_once_with({"folder_id": None}, returning="minimal")


# --- OPML ------------------------------------------------------------------------

def test_export_groups_by_folder_and_uses_custom_titles(client):
    c, mock_db = client
    tables = _tables(mock_db, [_folder(F1, "Tech", 0), _folder(F2, "Empty", 1)])
    tables["user_feeds"].select.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(data=[
        {"custom_title": None, "folder_id": None,
         "feeds": {"title": "Loose", "url": "https://l.example/rss", "website_url": None}},
        {"custom_title": "My HN", "folder_id": F1,
         "feeds": {"title": "Hacker News", "url": "https://hn.example/rss", "website_url": "https://hn.example"}},
    ])
    resp = c.get("/api/me/export/opml", headers=_auth())
    assert resp.status_code == 200
    body = ET.fromstring(resp.content).find("body")
    top = body.findall("outline")
    assert [o.get("text") for o in top] == ["Loose", "Tech"]  # empty folders are left out
    assert top[0].get("xmlUrl") == "https://l.example/rss"
    inner = top[1].findall("outline")
    assert [(o.get("title"), o.get("xmlUrl")) for o in inner] == [("My HN", "https://hn.example/rss")]
    assert top[1].get("xmlUrl") is None


def _import(c, opml: bytes, *, screened=None, created=None):
    async def fake_validate(url):
        return url

    async def fake_fetch(url):
        return MagicMock(title="Catalog title", description=None, website_url=None,
                         language=None, articles=[])

    with (
        patch("routers.opml.validate_fetch_url", new=fake_validate),
        patch("routers.opml.fetch_and_parse", new=fake_fetch),
        patch("routers.opml.screen_new_source", return_value=screened),
        patch("routers.opml.import_readable_source",
              side_effect=created if isinstance(created, list) else lambda db, data: created),
        patch("routers.opml.create_user_folder") as create_folder,
    ):
        create_folder.side_effect = lambda db, user_id, name, existing: _folder(F2, name, len(existing))
        resp = c.post("/api/me/import/opml", headers=_auth(),
                      files={"file": ("feeds.opml", opml, "text/x-opml")})
    return resp, create_folder


def test_import_creates_folders_and_keeps_names_as_custom_titles(client):
    c, mock_db = client
    tables = _tables(mock_db, [_folder(F1, "Tech", 0)])
    tables["user_feeds"].upsert.return_value.execute.return_value = MagicMock(data=[{"feed_id": FEED}])
    opml = b"""<opml version="2.0"><body>
      <outline text="TECH"><outline text="Nickname" xmlUrl="https://a.example/rss"/></outline>
      <outline text="Reading"><outline text="Inner"><outline text="Catalog title" xmlUrl="https://b.example/rss"/></outline></outline>
    </body></opml>"""
    other = "44444444-4444-4444-4444-444444444444"
    resp, create_folder = _import(c, opml, created=[
        {"id": FEED, "title": "Catalog title"}, {"id": other, "title": "Catalog title"}])
    assert resp.status_code == 200 and resp.json()["subscribed"] == 2

    # "TECH" reuses the existing "Tech"; nested outlines become one "Reading / Inner".
    create_folder.assert_called_once()
    assert create_folder.call_args[0][2] == "Reading / Inner"
    upserts = [call[0][0] for call in tables["user_feeds"].upsert.call_args_list]
    assert upserts == [
        {"user_id": USER, "feed_id": FEED, "folder_id": F1, "custom_title": "Nickname"},
        # Same name as the catalog: no custom title.
        {"user_id": USER, "feed_id": other, "folder_id": F2},
    ]


def test_import_keeps_the_readers_existing_folder_and_name(client):
    c, mock_db = client
    tables = _tables(mock_db, [_folder(F1, "Tech", 0)],
                     subs=[{"feed_id": FEED, "folder_id": F2, "custom_title": "Mine"}])
    tables["user_feeds"].upsert.return_value.execute.return_value = MagicMock(data=[{"feed_id": FEED}])
    opml = b"""<opml version="2.0"><body>
      <outline text="Tech"><outline text="Other name" xmlUrl="https://a.example/rss"/></outline>
    </body></opml>"""
    resp, create_folder = _import(c, opml, created={"id": FEED, "title": "Catalog title"})
    assert resp.status_code == 200
    create_folder.assert_not_called()
    tables["user_feeds"].upsert.assert_called_once_with(
        {"user_id": USER, "feed_id": FEED}, on_conflict="user_id,feed_id")


def test_new_catalog_source_takes_the_feeds_own_title(client):
    c, mock_db = client
    tables = _tables(mock_db)
    tables["user_feeds"].upsert.return_value.execute.return_value = MagicMock(data=[{"feed_id": FEED}])
    opml = b"""<opml version="2.0"><body><outline text="Nickname" xmlUrl="https://a.example/rss"/></body></opml>"""
    with patch("routers.opml.import_readable_source", return_value={"id": FEED, "title": "Catalog title"}) as imp:
        async def fake_validate(url):
            return url

        async def fake_fetch(url):
            return MagicMock(title="Catalog title", description=None, website_url=None, language=None, articles=[])

        with (
            patch("routers.opml.validate_fetch_url", new=fake_validate),
            patch("routers.opml.fetch_and_parse", new=fake_fetch),
            patch("routers.opml.screen_new_source", return_value=None),
        ):
            resp = c.post("/api/me/import/opml", headers=_auth(),
                          files={"file": ("feeds.opml", opml, "text/x-opml")})
    assert resp.status_code == 200
    assert imp.call_args[0][1]["title"] == "Catalog title"
    tables["user_feeds"].upsert.assert_called_once_with(
        {"user_id": USER, "feed_id": FEED, "custom_title": "Nickname"}, on_conflict="user_id,feed_id")
