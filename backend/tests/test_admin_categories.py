from tests.discovery_fakes import FakeDB

KEY = {"x-api-key": "test-admin-key"}


def _use(client, fake):
    from database import get_client
    from main import app
    app.dependency_overrides[get_client] = lambda: fake


def _feeds():
    return FakeDB(feeds=[
        {"id": "1", "category": "科技"}, {"id": "2", "category": "科技"},
        {"id": "3", "category": "Technology"}, {"id": "4", "category": None},
        {"id": "5", "category": "生活", "archived_at": "2026-12-01T00:00:00Z"},
    ])


def test_category_endpoints_need_admin_auth(client):
    c, db = client
    assert c.get("/api/admin/feeds/categories").status_code in (401, 422)
    assert c.post("/api/admin/feeds/categories/rename", json={"from": "a", "to": "b"},
                  headers={"x-api-key": "nope"}).status_code == 403
    db.table.assert_not_called()


def test_counts_every_spelling_including_archived_sources(client):
    c, _ = client
    fake = _feeds()
    _use(c, fake)
    body = c.get("/api/admin/feeds/categories", headers=KEY).json()
    assert body["items"] == [
        {"category": "科技", "count": 2},
        {"category": "Technology", "count": 1},
        {"category": "生活", "count": 1},
    ]


def test_renaming_onto_an_existing_category_merges_them(client):
    c, _ = client
    fake = _feeds()
    _use(c, fake)
    result = c.post("/api/admin/feeds/categories/rename", json={"from": "Technology", "to": " 科技 "}, headers=KEY)
    assert result.json() == {"updated": 1}
    assert [r["category"] for r in fake.rows("feeds")] == ["科技", "科技", "科技", None, "生活"]


def test_an_empty_target_clears_the_category(client):
    c, _ = client
    fake = _feeds()
    _use(c, fake)
    assert c.post("/api/admin/feeds/categories/rename", json={"from": "生活", "to": ""}, headers=KEY).json() == {"updated": 1}
    assert fake.rows("feeds")[4]["category"] is None


def _tagged():
    return FakeDB(feeds=[
        {"id": "1", "tags": ["AI", "開發"]}, {"id": "2", "tags": ["人工智慧", "AI"]},
        {"id": "3", "tags": ["人工智慧"]}, {"id": "4", "tags": []},
    ])


def test_tag_counts_and_merge_keep_one_copy_per_source(client):
    c, _ = client
    fake = _tagged()
    _use(c, fake)
    assert c.get("/api/admin/feeds/tags", headers=KEY).json()["items"] == [
        {"tag": "AI", "count": 2}, {"tag": "人工智慧", "count": 2}, {"tag": "開發", "count": 1},
    ]
    assert c.post("/api/admin/feeds/tags/rename", json={"from": "人工智慧", "to": "AI"}, headers=KEY).json() == {"updated": 2}
    assert [r["tags"] for r in fake.rows("feeds")] == [["AI", "開發"], ["AI"], ["AI"], []]


def test_an_empty_tag_target_removes_the_tag(client):
    c, _ = client
    fake = _tagged()
    _use(c, fake)
    assert c.post("/api/admin/feeds/tags/rename", json={"from": "開發", "to": ""}, headers=KEY).json() == {"updated": 1}
    assert fake.rows("feeds")[0]["tags"] == ["AI"]
