"""Admin feed list and metadata endpoints: paging, filters and miss paths.

The mock chains below are spelled out to the exact builder calls each route
makes, so a renamed or dropped filter fails the test instead of silently
matching an auto-created MagicMock attribute.
"""
from __future__ import annotations

import os
from unittest.mock import MagicMock, patch
from uuid import uuid4

import pytest



def _headers():
    return {"x-api-key": os.environ["ADMIN_API_KEY"]}


def _feed_row(**extra):
    row = {
        "id": str(uuid4()),
        "title": "T",
        "url": "https://example.com/rss",
        "created_at": "2026-01-01T00:00:00Z",
        "updated_at": "2026-01-01T00:00:00Z",
    }
    row.update(extra)
    return row


def test_source_health_pages_past_the_postgrest_row_cap(client):
    c, mock_db = client
    first = [{"id": f"a{i}"} for i in range(500)]
    second = [{"id": "b0"}, {"id": "b1"}]
    chain = mock_db.table.return_value.select.return_value.is_.return_value.order.return_value
    chain.range.return_value.execute.side_effect = [MagicMock(data=first), MagicMock(data=second)]

    with patch("services.source_health.summarize_source_health", return_value={"ok": True}) as summarize:
        resp = c.get("/api/admin/feeds/source-health", headers=_headers())

    assert resp.status_code == 200
    assert resp.json() == {"ok": True}
    assert [call.args for call in chain.range.call_args_list] == [(0, 499), (500, 999)]
    sources = summarize.call_args.args[0]
    assert len(sources) == 502
    mock_db.table.return_value.select.return_value.is_.assert_called_with("archived_at", "null")


def test_source_health_stops_on_an_empty_page(client):
    c, mock_db = client
    chain = mock_db.table.return_value.select.return_value.is_.return_value.order.return_value
    chain.range.return_value.execute.return_value = MagicMock(data=None)

    with patch("services.source_health.summarize_source_health", return_value={}) as summarize:
        resp = c.get("/api/admin/feeds/source-health", headers=_headers())

    assert resp.status_code == 200
    chain.range.assert_called_once_with(0, 499)
    assert summarize.call_args.args[0] == []


def test_update_source_metadata_writes_only_sent_fields(client):
    c, mock_db = client
    row = _feed_row(article_cap=300)
    update_chain = mock_db.table.return_value.update.return_value.eq.return_value
    update_chain.execute.return_value = MagicMock(data=[row])

    resp = c.patch(f"/api/admin/feeds/{row['id']}/source", json={"article_cap": 300}, headers=_headers())

    assert resp.status_code == 200
    assert resp.json()["article_cap"] == 300
    mock_db.table.return_value.update.assert_called_once_with({"article_cap": 300})
    mock_db.table.return_value.select.assert_not_called()


def test_update_source_metadata_with_empty_body_reads_the_row(client):
    c, mock_db = client
    row = _feed_row()
    mock_db.table.return_value.select.return_value.eq.return_value.execute.return_value = MagicMock(data=[row])

    resp = c.patch(f"/api/admin/feeds/{row['id']}/source", json={}, headers=_headers())

    assert resp.status_code == 200
    mock_db.table.return_value.update.assert_not_called()
    mock_db.table.return_value.select.assert_called_once_with("*")


@pytest.mark.parametrize("execute_return", [MagicMock(data=[]), None])
def test_update_source_metadata_missing_feed_is_404(client, execute_return):
    c, mock_db = client
    mock_db.table.return_value.update.return_value.eq.return_value.execute.return_value = execute_return

    resp = c.patch(f"/api/admin/feeds/{uuid4()}/source", json={"first_party": True}, headers=_headers())

    assert resp.status_code == 404


def test_archive_feed_sets_archived_at(client):
    c, mock_db = client
    row = _feed_row()
    mock_db.table.return_value.select.return_value.eq.return_value.maybe_single.return_value.execute.return_value = MagicMock(data=row)
    archived = dict(row, archived_at="2026-12-22T00:00:00Z")
    mock_db.table.return_value.update.return_value.eq.return_value.execute.return_value = MagicMock(data=[archived])

    resp = c.patch(f"/api/admin/feeds/{row['id']}/archive", headers=_headers())

    assert resp.status_code == 200
    assert resp.json()["archived_at"].startswith("2026-12-22")
    changes = mock_db.table.return_value.update.call_args.args[0]
    assert set(changes) == {"archived_at"}
    mock_db.table.return_value.update.return_value.eq.assert_called_once_with("id", row["id"])


@pytest.mark.parametrize("archived,filtered", [("true", "not"), ("false", "is")])
def test_list_all_feeds_archived_filter(client, archived, filtered):
    c, mock_db = client
    select = mock_db.table.return_value.select.return_value
    row = _feed_row()
    result = MagicMock(data=[row], count=1)
    select.not_.is_.return_value.range.return_value.order.return_value.execute.return_value = result
    select.is_.return_value.range.return_value.order.return_value.execute.return_value = result

    resp = c.get(f"/api/admin/feeds?archived={archived}", headers=_headers())

    assert resp.status_code == 200
    assert resp.json()["total"] == 1
    if filtered == "not":
        select.not_.is_.assert_called_once_with("archived_at", "null")
        select.is_.assert_not_called()
    else:
        select.is_.assert_called_once_with("archived_at", "null")
        select.not_.is_.assert_not_called()


def test_list_all_feeds_search_matches_title_or_address_as_a_literal(client):
    c, mock_db = client
    filtered = mock_db.table.return_value.select.return_value.is_.return_value
    row = _feed_row(title="Rust Weekly")
    filtered.or_.return_value.range.return_value.order.return_value.execute.return_value = MagicMock(data=[row], count=1)

    resp = c.get("/api/admin/feeds?archived=false&search=%20rust,%20(x)%20", headers=_headers())

    assert resp.status_code == 200
    assert resp.json()["items"][0]["title"] == "Rust Weekly"
    # Trimmed, wrapped in %…%, and quoted so `,` and `()` stay part of the text.
    filtered.or_.assert_called_once_with('title.ilike."%rust, (x)%",url.ilike."%rust, (x)%"')


def test_list_all_feeds_blank_or_long_search(client):
    c, mock_db = client
    filtered = mock_db.table.return_value.select.return_value.is_.return_value
    filtered.range.return_value.order.return_value.execute.return_value = MagicMock(data=[], count=0)

    assert c.get("/api/admin/feeds?archived=false&search=%20%20", headers=_headers()).status_code == 200
    filtered.or_.assert_not_called()
    assert c.get("/api/admin/feeds?search=" + "x" * 201, headers=_headers()).status_code == 422


def test_list_unhealthy_feeds_filters_and_orders_worst_first(client):
    c, mock_db = client
    row = {"id": str(uuid4()), "title": "T", "url": "https://example.com/rss",
           "health_score": 10, "consecutive_failures": 4}
    chain = mock_db.table.return_value.select.return_value
    chain.lte.return_value.is_.return_value.order.return_value.limit.return_value.execute.return_value = MagicMock(data=[row])

    resp = c.get("/api/admin/feeds/unhealthy?threshold=30&limit=5", headers=_headers())

    assert resp.status_code == 200
    assert resp.json()[0]["health_score"] == 10
    chain.lte.assert_called_once_with("health_score", 30)
    chain.lte.return_value.is_.assert_called_once_with("archived_at", "null")
    chain.lte.return_value.is_.return_value.order.assert_called_once_with("health_score")
    chain.lte.return_value.is_.return_value.order.return_value.limit.assert_called_once_with(5)


def test_list_archived_feeds_newest_first(client):
    c, mock_db = client
    row = _feed_row(archived_at="2026-12-01T00:00:00Z")
    chain = mock_db.table.return_value.select.return_value.not_.is_.return_value
    chain.order.return_value.limit.return_value.execute.return_value = MagicMock(data=[row])

    resp = c.get("/api/admin/feeds/archived?limit=7", headers=_headers())

    assert resp.status_code == 200
    assert resp.json()[0]["id"] == row["id"]
    mock_db.table.return_value.select.return_value.not_.is_.assert_called_once_with("archived_at", "null")
    chain.order.assert_called_once_with("archived_at", desc=True)
    chain.order.return_value.limit.assert_called_once_with(7)


@pytest.mark.parametrize("path", ["/api/admin/feeds/unhealthy", "/api/admin/feeds/archived"])
def test_list_endpoints_reject_out_of_range_limit(client, path):
    c, _ = client
    assert c.get(f"{path}?limit=0", headers=_headers()).status_code == 422
    assert c.get(f"{path}?limit=1001", headers=_headers()).status_code == 422


def test_import_from_url_fetch_failure_is_400_without_details(client):
    c, mock_db = client

    async def fake_validate(url):
        return url

    async def failing_fetch(url):
        raise RuntimeError("upstream said secret-token-123")

    with (
        patch("routers.admin.validate_fetch_url", new=fake_validate),
        patch("routers.admin.fetch_and_parse", new=failing_fetch),
    ):
        resp = c.post("/api/admin/feeds/from-url", json={"feed_url": "https://example.com/rss"}, headers=_headers())

    assert resp.status_code == 400
    assert resp.json() == {"detail": "Failed to fetch feed"}
    mock_db.table.assert_not_called()


def test_import_from_url_empty_upsert_is_500(client):
    from types import SimpleNamespace

    c, mock_db = client

    async def fake_validate(url):
        return url

    async def fake_fetch(url):
        return SimpleNamespace(title="T", description=None, website_url=None, language=None, articles=[])

    mock_db.table.return_value.upsert.return_value.execute.return_value = MagicMock(data=[])
    with (
        patch("routers.admin.validate_fetch_url", new=fake_validate),
        patch("routers.admin.fetch_and_parse", new=fake_fetch),
        patch("routers.admin.screen_new_source", return_value=None),
        patch("routers.admin.resolve_feed_language", return_value=None),
    ):
        resp = c.post("/api/admin/feeds/from-url", json={"feed_url": "https://example.com/rss"}, headers=_headers())

    assert resp.status_code == 500
    assert resp.json() == {"detail": "Failed to upsert feed"}


def test_update_source_metadata_cleans_descriptive_fields(client):
    c, mock_db = client
    row = _feed_row(title="阮一峰", language="zh")
    mock_db.table.return_value.update.return_value.eq.return_value.execute.return_value = MagicMock(data=[row])

    resp = c.patch(
        f"/api/admin/feeds/{row['id']}/source",
        json={"title": "  阮一峰\u200b的網絡日誌 ", "category": "  ", "tags": ["AI", "ai", " 技術 "], "language": "zh-TW"},
        headers=_headers(),
    )

    assert resp.status_code == 200
    mock_db.table.return_value.update.assert_called_once_with(
        {"title": "阮一峰的網絡日誌", "category": None, "tags": ["AI", "技術"], "language": "zh"}
    )


def test_update_source_metadata_language_null_clears_it(client):
    c, mock_db = client
    row = _feed_row()
    mock_db.table.return_value.update.return_value.eq.return_value.execute.return_value = MagicMock(data=[row])

    assert c.patch(f"/api/admin/feeds/{row['id']}/source", json={"language": None}, headers=_headers()).status_code == 200
    mock_db.table.return_value.update.assert_called_once_with({"language": None})


@pytest.mark.parametrize("body", [{"title": None}, {"title": "\u200b "}, {"tags": None}, {"language": "中文"}])
def test_update_source_metadata_rejects_bad_descriptive_fields(client, body):
    c, mock_db = client
    resp = c.patch(f"/api/admin/feeds/{uuid4()}/source", json=body, headers=_headers())
    assert resp.status_code == 422
    mock_db.table.return_value.update.assert_not_called()
