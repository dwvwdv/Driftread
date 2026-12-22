from __future__ import annotations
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


def test_export_opml(client):
    c, mock_db = client
    mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[
            {"feeds": {"title": "Feed A", "url": "https://a.example/rss", "website_url": "https://a.example"}},
            {"feeds": {"title": "Feed B", "url": "https://b.example/atom", "website_url": "https://b.example"}},
        ]
    )
    resp = c.get(
        "/api/me/export/opml",
        headers={"Authorization": f"Bearer {_token()}"},
    )
    assert resp.status_code == 200
    body = resp.text
    assert "opml" in body
    assert "https://a.example/rss" in body
    assert "https://b.example/atom" in body


def test_import_opml_invalid_xml(client):
    c, _ = client
    resp = c.post(
        "/api/me/import/opml",
        headers={"Authorization": f"Bearer {_token()}"},
        files={"file": ("bad.opml", b"<not xml", "text/x-opml")},
    )
    assert resp.status_code == 400
    # Shown to the reader as is: their language, and no parser internals.
    assert resp.json()["detail"] == "OPML 檔案格式不正確"


def test_import_opml_rejects_private_outline_url(client):
    c, mock_db = client
    opml = b"""<opml version="2.0"><body>
      <outline text="internal" xmlUrl="http://127.0.0.1:8000/admin"/>
    </body></opml>"""
    resp = c.post(
        "/api/me/import/opml",
        headers={"Authorization": f"Bearer {_token()}"},
        files={"file": ("feeds.opml", opml, "text/x-opml")},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["imported"] == 0
    assert len(body["failed"]) == 1
    assert "127.0.0.1" in body["failed"][0]
    # The unsafe URL must never reach the feeds table.
    mock_db.table.assert_not_called()


def test_import_opml_rejects_entity_expansion(client):
    """A billion-laughs / XXE payload must be rejected as bad input (400),
    not blow up memory/CPU or crash the request with an unhandled error."""
    c, mock_db = client
    opml = b"""<?xml version="1.0"?>
    <!DOCTYPE opml [
      <!ENTITY a "spam">
      <!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">
    ]>
    <opml version="2.0"><body>
      <outline text="&b;" xmlUrl="http://example.com/rss"/>
    </body></opml>"""
    resp = c.post(
        "/api/me/import/opml",
        headers={"Authorization": f"Bearer {_token()}"},
        files={"file": ("feeds.opml", opml, "text/x-opml")},
    )
    assert resp.status_code == 400
    mock_db.table.assert_not_called()
    assert "entity" not in resp.json()["detail"].lower()


def test_import_opml_caps_outline_count(client):
    c, _ = client
    outlines = "".join(
        f'<outline text="f{i}" xmlUrl="http://127.0.0.1/{i}"/>' for i in range(250)
    )
    opml = f'<opml version="2.0"><body>{outlines}</body></opml>'.encode()
    resp = c.post(
        "/api/me/import/opml",
        headers={"Authorization": f"Bearer {_token()}"},
        files={"file": ("feeds.opml", opml, "text/x-opml")},
    )
    assert resp.status_code == 200
    body = resp.json()
    # 200 processed (all rejected: private IP) + 1 notice about the 50 skipped.
    assert len(body["failed"]) == 201
    assert any("另有 50 個來源沒有匯入" in msg for msg in body["failed"])


def test_import_opml_maps_mirror_and_skips_comment_feed(client):
    from unittest.mock import patch

    c, mock_db = client
    opml = b"""<opml version="2.0"><body>
      <outline text="mirror" xmlUrl="https://a.example/rss"/>
      <outline text="comments" xmlUrl="https://b.example/feed"/>
    </body></opml>"""

    async def fake_validate(url):
        return url

    async def fake_fetch(url):
        return MagicMock(title="T", description=None, website_url=None, language=None, articles=[])

    def screen(db, url, parsed):
        if url.startswith("https://a."):
            return ("mirror", {"id": "existing-feed"})
        return ("comment_feed", None)

    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[{"feed_id": "existing-feed"}])
    with (
        patch("routers.opml.validate_fetch_url", new=fake_validate),
        patch("routers.opml.fetch_and_parse", new=fake_fetch),
        patch("routers.opml.screen_new_source", side_effect=screen),
        patch("routers.opml.import_readable_source") as create,
    ):
        resp = c.post(
            "/api/me/import/opml",
            headers={"Authorization": f"Bearer {_token()}"},
            files={"file": ("feeds.opml", opml, "text/x-opml")},
        )

    assert resp.status_code == 200
    body = resp.json()
    assert body["imported"] == 1 and body["subscribed"] == 1
    assert body["failed"] == ["https://b.example/feed: 這是留言的 feed，不能匯入"]
    create.assert_not_called()
    mock_db.table.return_value.upsert.assert_called_once_with(
        {"user_id": "user-abc", "feed_id": "existing-feed"}, on_conflict="user_id,feed_id",
    )


def test_import_opml_subscribes_once_to_aliases_in_the_same_file(client):
    from unittest.mock import patch

    c, mock_db = client
    opml = b"""<opml version="2.0"><body>
      <outline text="feed" xmlUrl="https://a.example/feed"/>
      <outline text="rss" xmlUrl="https://a.example/rss"/>
    </body></opml>"""
    items = [MagicMock(url=f"https://a.example/post/{i}", title=None, summary=None) for i in range(6)]

    async def fake_validate(url):
        return url

    async def fake_fetch(url):
        return MagicMock(title="T", description=None, website_url=None, language=None, articles=items)

    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[{"feed_id": "new-feed"}])
    with (
        patch("routers.opml.validate_fetch_url", new=fake_validate),
        patch("routers.opml.fetch_and_parse", new=fake_fetch),
        patch("routers.opml.screen_new_source", return_value=None),
        patch("routers.opml.import_readable_source", return_value={"id": "new-feed"}) as create,
    ):
        resp = c.post(
            "/api/me/import/opml",
            headers={"Authorization": f"Bearer {_token()}"},
            files={"file": ("feeds.opml", opml, "text/x-opml")},
        )

    assert resp.status_code == 200
    body = resp.json()
    assert body["imported"] == 1
    assert body["failed"] == [
        "https://a.example/rss: 與 https://a.example/feed 的文章相同，只訂閱了那一個"
    ]
    create.assert_called_once()


def test_import_opml_stores_the_resolved_language(client):
    """An imported source gets the same language policy as a scheduled
    refresh: metadata is normalized and a missing one is detected from text."""
    from types import SimpleNamespace
    from unittest.mock import patch

    c, mock_db = client
    opml = b"""<opml version="2.0"><body>
      <outline text="en" xmlUrl="https://en.example/rss"/>
      <outline text="zh" xmlUrl="https://zh.example/rss"/>
    </body></opml>"""
    zh_posts = [SimpleNamespace(url=f"https://zh.example/p/{i}", title="今天在城市邊緣散步時看見的風景與想法",
                                summary="漂流閱讀是一個幫助讀者發現新資訊來源的平台") for i in range(4)]

    async def fake_validate(url):
        return url

    async def fake_fetch(url):
        if url.startswith("https://en."):
            return SimpleNamespace(title="En", description=None, website_url=None, language="EN_us", articles=[])
        return SimpleNamespace(title="中文", description=None, website_url=None, language=None, articles=zh_posts)

    stored = []

    def create(db, data):
        stored.append(data)
        return {"id": f"feed-{len(stored)}"}

    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[{"feed_id": "x"}])
    with (
        patch("routers.opml.validate_fetch_url", new=fake_validate),
        patch("routers.opml.fetch_and_parse", new=fake_fetch),
        patch("routers.opml.screen_new_source", return_value=None),
        patch("routers.opml.import_readable_source", side_effect=create),
    ):
        resp = c.post(
            "/api/me/import/opml",
            headers={"Authorization": f"Bearer {_token()}"},
            files={"file": ("feeds.opml", opml, "text/x-opml")},
        )

    assert resp.status_code == 200
    assert [d["language"] for d in stored] == ["en", "zh"]


def test_import_opml_names_an_untitled_feed_after_its_outline(client):
    """A feed with no channel title only has a stand-in (its host); the
    outline's name is the better catalogue title then."""
    from unittest.mock import patch
    from rss_parser import parse_feed

    c, mock_db = client
    opml = b"""<opml version="2.0"><body>
      <outline text="My Friend's Blog" xmlUrl="https://friend.example/rss"/>
      <outline text="Nickname" xmlUrl="https://titled.example/rss"/>
    </body></opml>"""

    async def fake_validate(url):
        return url

    async def fake_fetch(url):
        if "friend" in url:
            return parse_feed('<rss version="2.0"><channel><link>https://friend.example/</link></channel></rss>')
        return parse_feed('<rss version="2.0"><channel><title>Real Title</title><link>https://titled.example/</link></channel></rss>')

    stored = []

    def create(db, data):
        stored.append(data)
        return {"id": f"feed-{len(stored)}"}

    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[{"feed_id": "x"}])
    with (
        patch("routers.opml.validate_fetch_url", new=fake_validate),
        patch("routers.opml.fetch_and_parse", new=fake_fetch),
        patch("routers.opml.screen_new_source", return_value=None),
        patch("routers.opml.import_readable_source", side_effect=create),
    ):
        resp = c.post(
            "/api/me/import/opml",
            headers={"Authorization": f"Bearer {_token()}"},
            files={"file": ("feeds.opml", opml, "text/x-opml")},
        )

    assert resp.status_code == 200
    assert [d["title"] for d in stored] == ["My Friend's Blog", "Real Title"]


def test_import_opml_is_rate_limited_per_client(client):
    # Each file can make the server fetch up to 200 client-chosen URLs, so
    # repeated uploads are bounded like /discover (rate_limit.py).
    from routers.opml import OPML_IMPORTS_PER_WINDOW

    c, mock_db = client
    headers = {"Authorization": f"Bearer {_token()}"}
    files = {"file": ("feeds.opml", b"not xml", "text/xml")}
    for _ in range(OPML_IMPORTS_PER_WINDOW):
        assert c.post("/api/me/import/opml", files=files, headers=headers).status_code == 400
    resp = c.post("/api/me/import/opml", files=files, headers=headers)
    assert resp.status_code == 429
    assert int(resp.headers["Retry-After"]) > 0
    mock_db.table.assert_not_called()
