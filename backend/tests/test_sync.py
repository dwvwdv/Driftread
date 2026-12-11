from unittest.mock import Mock

import pytest

from auth import AuthUser, get_current_user
from routers.sync import decode_sync_cursor, sync_cursor


def test_offline_replay_auth_validation_owner_scope_and_revocation(client):
    c, db = client
    operation = {'article_id': '11111111-1111-1111-1111-111111111111', 'kind': 'favorite', 'enabled': True}
    assert c.post('/api/me/sync/operations', json=operation).status_code == 401
    db.rpc.assert_not_called()
    from main import app
    app.dependency_overrides[get_current_user] = lambda: AuthUser('owner')
    try:
        for invalid in ({**operation, 'user_id': 'other'}, {**operation, 'kind': 'subscribe'}, {**operation, 'enabled': 'true'}):
            assert c.post('/api/me/sync/operations', json=invalid).status_code == 422
        db.rpc.assert_not_called()
        call = Mock(spec=['execute']); call.execute.return_value = Mock(data='applied')
        db.rpc.return_value = call
        for user_id in ('owner', 'other'):
            app.dependency_overrides[get_current_user] = lambda uid=user_id: AuthUser(uid)
            assert c.post('/api/me/sync/operations', json=operation).status_code == 204
            db.rpc.assert_called_with('replay_personal_article_state', {
                'p_user_id': user_id, 'p_article_id': operation['article_id'], 'p_kind': 'favorite', 'p_enabled': True})
        call.execute.return_value = Mock(data='unavailable')
        assert c.post('/api/me/sync/operations', json=operation).status_code == 404
        call.execute.return_value = Mock(data='retry')
        busy = c.post('/api/me/sync/operations', json=operation)
        assert busy.status_code == 503
        assert busy.headers['retry-after'] == '1'
    finally:
        app.dependency_overrides.pop(get_current_user, None)


D1 = 'a' * 32
D2 = 'b' * 32


def _legacy_cursor(user, sequence):
    import base64, json
    return base64.urlsafe_b64encode(json.dumps({"v": 1, "user": user, "sequence": sequence}).encode()).decode().rstrip("=")


def test_sync_cursor_rejects_other_account_and_malformed_input():
    from fastapi import HTTPException
    cursor = sync_cursor('owner', D1)
    assert decode_sync_cursor(cursor, 'owner') == D1
    # Ledger-era cursors stay valid for their own account and resend once.
    assert decode_sync_cursor(_legacy_cursor('owner', 7), 'owner') is None
    for value in (cursor, _legacy_cursor('owner', 7), '[]', 'e30', '%%%'):
        with pytest.raises(HTTPException):
            decode_sync_cursor(value, 'another')
    for digest in ('A' * 32, 'a' * 31, 'g' * 32, 123):
        with pytest.raises(HTTPException):
            decode_sync_cursor(sync_cursor('owner', digest), 'owner')


def test_sync_requires_auth_and_does_not_trust_cursor_user(client):
    c, db = client
    assert c.get('/api/me/sync').status_code == 401
    db.rpc.assert_not_called()
    from main import app
    app.dependency_overrides[get_current_user] = lambda: AuthUser('owner')
    try:
        assert c.get('/api/me/sync?cursor=' + sync_cursor('other', D1)).status_code == 400
        db.rpc.assert_not_called()
        call = Mock(spec=['execute']); call.execute.return_value = Mock(data={
            'digest':D2,'changed':True,'reset':False,'items':[],'cache_limit':100})
        db.rpc.return_value = call
        response = c.get('/api/me/sync?cursor=' + sync_cursor('owner', D1))
        assert response.status_code == 200
        body = response.json()
        assert body['account_id'] == 'owner' and 'digest' not in body
        assert decode_sync_cursor(body['cursor'],'owner') == D2
        db.rpc.assert_called_once_with('personal_sync_snapshot', {'p_user_id':'owner','p_since':D1,'p_pending_ids':[]})
        assert response.headers['cache-control'] == 'private, no-store'
    finally:
        app.dependency_overrides.pop(get_current_user,None)
