"""/me/mute-keywords (migration 20261211100000_stream_mute_keywords.sql)."""
from __future__ import annotations
import os
import time
from unittest.mock import MagicMock

import jwt

os.environ.setdefault("SUPABASE_JWT_SECRET", "test-jwt-secret-please-change-and-make-32-bytes-long")

USER = "user-abc"
K1 = "11111111-1111-1111-1111-111111111111"


def _auth(sub: str = USER) -> dict[str, str]:
    token = jwt.encode(
        {"sub": sub, "aud": "authenticated", "is_anonymous": False, "exp": int(time.time()) + 3600},
        os.environ["SUPABASE_JWT_SECRET"], algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


def _table(mock_db, rows=()):
    table = MagicMock(name="user_mute_keywords")
    mock_db.table.side_effect = lambda name: {"user_mute_keywords": table}[name]
    table.select.return_value.eq.return_value.order.return_value.execute.return_value = MagicMock(data=list(rows))
    return table


def _row(kid, keyword):
    return {"id": kid, "keyword": keyword, "created_at": None}


def test_list_reads_only_the_callers_keywords(client):
    c, mock_db = client
    table = _table(mock_db, [_row(K1, "crypto")])

    resp = c.get("/api/me/mute-keywords", headers=_auth())

    assert resp.status_code == 200
    assert [k["keyword"] for k in resp.json()] == ["crypto"]
    table.select.return_value.eq.assert_called_once_with("user_id", USER)


def test_add_normalizes_whitespace_and_writes_the_callers_id(client):
    c, mock_db = client
    table = _table(mock_db)
    table.insert.return_value.execute.return_value = MagicMock(data=[_row(K1, "rust lang")])

    resp = c.post("/api/me/mute-keywords", json={"keyword": "  rust   lang "}, headers=_auth())

    assert resp.status_code == 201
    table.insert.assert_called_once_with({"user_id": USER, "keyword": "rust lang"})


def test_add_rejects_duplicates_case_insensitively(client):
    c, mock_db = client
    table = _table(mock_db, [_row(K1, "Crypto")])

    resp = c.post("/api/me/mute-keywords", json={"keyword": "CRYPTO"}, headers=_auth())

    assert resp.status_code == 409
    table.insert.assert_not_called()


def test_add_rejects_blank_and_over_limit(client):
    c, mock_db = client
    table = _table(mock_db, [_row(f"00000000-0000-0000-0000-{i:012d}", f"k{i}") for i in range(50)])

    assert c.post("/api/me/mute-keywords", json={"keyword": "   "}, headers=_auth()).status_code == 422
    assert c.post("/api/me/mute-keywords", json={"keyword": "new"}, headers=_auth()).status_code == 400
    assert c.post("/api/me/mute-keywords", json={"keyword": "x" * 101}, headers=_auth()).status_code == 422
    table.insert.assert_not_called()


def test_delete_is_scoped_to_the_caller(client):
    c, mock_db = client
    table = _table(mock_db)

    resp = c.delete(f"/api/me/mute-keywords/{K1}", headers=_auth())

    assert resp.status_code == 204
    table.delete.return_value.eq.assert_called_once_with("user_id", USER)
    table.delete.return_value.eq.return_value.eq.assert_called_once_with("id", K1)


def test_requires_sign_in(client):
    c, _ = client
    assert c.get("/api/me/mute-keywords").status_code == 401
    assert c.post("/api/me/mute-keywords", json={"keyword": "x"}).status_code == 401


def test_heat_candidates_drop_muted_titles_case_insensitively():
    from routers.mute_keywords import without_muted_titles

    db = MagicMock()
    _table(db, [_row(K1, "Crypto")])
    snapshot = {
        "sources": [],
        "candidates": [{"id": "a", "title": "Weekly CRYPTO roundup"}, {"id": "b", "title": "Rust 2.0"},
                       {"id": "c", "title": None}],
        "evidence": [],
    }

    kept = without_muted_titles(db, USER, snapshot)

    assert [c["id"] for c in kept["candidates"]] == ["b", "c"]
    assert [c["id"] for c in snapshot["candidates"]] == ["a", "b", "c"]
    db.table("user_mute_keywords").select.return_value.eq.assert_called_once_with("user_id", USER)


def test_heat_snapshot_unchanged_without_keywords():
    from routers.mute_keywords import without_muted_titles

    db = MagicMock()
    _table(db, [])
    snapshot = {"candidates": [{"id": "a", "title": "Crypto"}]}

    assert without_muted_titles(db, USER, snapshot) is snapshot


def test_personal_heat_route_applies_mute_keywords(client):
    from unittest.mock import patch

    c, mock_db = client
    _table(mock_db, [_row(K1, "crypto")])
    seen = {}

    def rank(snapshot, signals, at, limit):
        seen["ids"] = [c["id"] for c in snapshot["candidates"]]
        return {"items": [], "next_cursor": None}

    mock_db.rpc.return_value.execute.return_value = MagicMock(
        data={"sources": [], "candidates": [{"id": "a", "title": "crypto"}, {"id": "b", "title": "ok"}],
              "evidence": []}
    )
    with patch("routers.personal_heat._load_signals"), patch("routers.personal_heat.rank_personal_heat", rank):
        resp = c.get("/api/me/personal-heat", headers=_auth())

    assert resp.status_code == 200
    assert seen["ids"] == ["b"]
