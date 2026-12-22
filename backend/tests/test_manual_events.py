from types import SimpleNamespace
from postgrest.exceptions import APIError

ID = "11111111-1111-1111-1111-111111111111"
TARGET = "22222222-2222-2222-2222-222222222222"
AUTH = {"X-API-Key": "test-admin-key"}


def test_admin_event_requires_authorization_before_db_access(client):
    c, db = client
    response = c.post(
        "/api/admin/events",
        json={"kind": "fact", "title": "Fact"},
        headers={"X-API-Key": "bad"},
    )
    assert response.status_code == 403
    db.table.assert_not_called()
    response = c.patch(
        f"/api/admin/events/{ID}",
        json={"expected_version": 1},
        headers={"X-API-Key": "bad"},
    )
    assert response.status_code == 403
    db.rpc.assert_not_called()


def test_member_change_and_relation_are_one_rpc(client):
    c, db = client
    db.rpc.return_value = SimpleNamespace(
        execute=lambda: SimpleNamespace(data={"id": ID, "version": 2})
    )
    response = c.patch(
        f"/api/admin/events/{ID}",
        headers=AUTH,
        json={
            "expected_version": 1,
            "members": [{"id": TARGET, "excluded": True}],
            "relation_target": TARGET,
            "relation": "UNRELATED",
        },
    )
    assert response.status_code == 200
    name, params = db.rpc.call_args.args
    assert name == "mutate_manual_event" and params["p_expected_version"] == 1
    assert params["p_members"] == [{"id": TARGET, "excluded": True}]
    assert params["p_relation"] == "UNRELATED"


def test_version_conflict_is_reviewable_409(client):
    c, db = client
    db.rpc.return_value.execute.side_effect = APIError(
        {"code": "40001", "message": "sensitive", "details": None, "hint": None}
    )
    response = c.patch(
        f"/api/admin/events/{ID}", headers=AUTH, json={"expected_version": 1}
    )
    assert (
        response.status_code == 409 and "Version conflict" in response.json()["detail"]
    )
    assert "sensitive" not in response.text


def test_conflicting_story_relations_return_safe_400(client):
    c, db = client
    db.rpc.return_value.execute.side_effect = APIError(
        {"code": "22023", "message": "conflicting relations; sensitive detail", "details": None, "hint": None}
    )
    response = c.post(
        f"/api/admin/stories/{ID}/merge", headers=AUTH,
        json={"target_id": TARGET, "source_version": 1, "target_version": 1},
    )
    assert response.status_code == 400
    assert response.json() == {"detail": "Invalid event change"}
    assert "sensitive" not in response.text


def test_public_read_never_requests_admin_projection(client):
    c, db = client
    db.rpc.return_value = SimpleNamespace(execute=lambda: SimpleNamespace(data=None))
    assert c.get(f"/api/events/{ID}").status_code == 404
    assert db.rpc.call_args.args[1] == {"p_id": ID, "p_admin": False}


def test_relation_taxonomy_and_merged_alias_contract(client):
    c, db = client
    assert (
        c.patch(
            f"/api/admin/events/{ID}",
            headers=AUTH,
            json={
                "expected_version": 1,
                "relation": "SEMANTIC_GUESS",
                "relation_target": TARGET,
            },
        ).status_code
        == 422
    )
    assert (
        c.patch(
            f"/api/admin/events/{ID}",
            headers=AUTH,
            json={"expected_version": 1, "relation": "SAME_EVENT"},
        ).status_code
        == 422
    )
    db.rpc.return_value = SimpleNamespace(
        execute=lambda: SimpleNamespace(data={"id": TARGET, "requested_id": ID})
    )
    response = c.get(f"/api/events/{ID}")
    assert response.json()["id"] == TARGET and response.json()["requested_id"] == ID


def test_expected_occurrence_and_roundup_relations_reach_mutation(client):
    c, db = client
    db.rpc.return_value = SimpleNamespace(execute=lambda: SimpleNamespace(data={"id": ID, "version": 2}))
    for relation in ["SAME_OCCURRENCE", "ROUNDUP"]:
        response = c.patch(f"/api/admin/events/{ID}", headers=AUTH, json={
            "expected_version": 1, "relation_target": TARGET, "relation": relation,
        })
        assert response.status_code == 200
        assert db.rpc.call_args.args[1]["p_relation"] == relation


def _rpc_error(db, code):
    db.rpc.return_value.execute.side_effect = APIError(
        {"code": code, "message": "internal detail", "details": None, "hint": None}
    )


def test_missing_or_merged_event_is_404_without_internal_text(client):
    c, db = client
    _rpc_error(db, "P0002")
    response = c.patch(f"/api/admin/events/{ID}", headers=AUTH, json={"expected_version": 1})
    assert response.status_code == 404
    assert "internal detail" not in response.text


def test_invalid_change_is_400_without_internal_text(client):
    c, db = client
    _rpc_error(db, "22023")
    response = c.patch(f"/api/admin/events/{ID}", headers=AUTH, json={"expected_version": 1})
    assert response.status_code == 400
    assert "internal detail" not in response.text


def test_unknown_database_errors_are_not_mapped_to_client_errors(client):
    # Only the three documented SQLSTATEs become 4xx; anything else stays an
    # error (a 500) instead of being reported as the client's fault.
    c, db = client
    _rpc_error(db, "XX000")
    response = c.patch(f"/api/admin/events/{ID}", headers=AUTH, json={"expected_version": 1})
    assert response.status_code == 500
    assert "internal detail" not in response.text


def test_admin_event_read_404_when_empty(client):
    c, db = client
    db.rpc.return_value.execute.return_value = SimpleNamespace(data=None)
    response = c.get(f"/api/admin/events/{ID}", headers=AUTH)
    assert response.status_code == 404
    assert db.rpc.call_args.args == ("read_manual_event", {"p_id": ID, "p_admin": True})


def test_list_events_filters_by_kind_and_bounds_limit(client):
    c, db = client
    query = db.table.return_value.select.return_value
    query.eq.return_value.order.return_value.order.return_value.limit.return_value.execute.return_value = (
        SimpleNamespace(data=[{"id": ID}])
    )
    response = c.get("/api/admin/events", headers=AUTH, params={"kind": "story", "limit": 5})
    assert response.status_code == 200 and response.json() == [{"id": ID}]
    query.eq.assert_called_once_with("kind", "story")
    query.eq.return_value.order.return_value.order.return_value.limit.assert_called_once_with(5)
    assert c.get("/api/admin/events", headers=AUTH, params={"kind": "other"}).status_code == 422
    assert c.get("/api/admin/events", headers=AUTH, params={"limit": 101}).status_code == 422
