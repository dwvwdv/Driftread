import time
from contextlib import contextmanager
from uuid import uuid4

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
import jwt
import os
import pytest

from auth import AuthUser
from database import get_client
from routers.admin import router as admin_router
from routers.manage_auth import router
from services import manage_auth as manage


@pytest.fixture
def api():
    app = FastAPI()
    app.include_router(router, prefix='/api')
    app.include_router(admin_router, prefix='/api')
    # Authentication / validation tests must not initialize a live DB client.
    app.dependency_overrides[get_client] = lambda: None
    return TestClient(app)


def token(uid=None, sid=None, aal='aal2', amr=None):
    return jwt.encode({'sub': uid or str(uuid4()), 'session_id': sid or str(uuid4()),
        'is_anonymous': False, 'aud': 'authenticated', 'exp': int(time.time()) + 600, 'aal': aal,
        'amr': amr if amr is not None else [{'method': 'totp', 'timestamp': int(time.time())},
                                            {'method': 'password', 'timestamp': int(time.time())}]},
        os.environ['SUPABASE_JWT_SECRET'], algorithm='HS256')


def fake_connection(admin_rows=()):
    """Answers only the admin lookup; any other statement fails the test."""
    class Cursor:
        def __init__(self):
            self.row = None

        def execute(self, sql, params=()):
            assert 'admin_users' in sql, sql
            self.row = {'?column?': 1} if params[0] in admin_rows else None

        def fetchone(self):
            return self.row

    @contextmanager
    def connection():
        yield Cursor()

    return connection


def user(uid=None, aal='aal2', amr=None):
    return AuthUser(uid or str(uuid4()), session_id=str(uuid4()), aal=aal,
                    amr=amr if amr is not None else [{'method': 'totp', 'timestamp': int(time.time())}])


def test_elevate_requires_login(api, monkeypatch):
    monkeypatch.setattr(manage, 'connection', lambda: pytest.fail('must not access DB'))
    assert api.post('/api/manage/auth/elevate').status_code == 401
    assert api.post('/api/manage/auth/elevate', headers={'Authorization': 'Bearer bad'}).status_code == 401


def test_telegram_endpoints_are_gone(api):
    headers = {'Authorization': f'Bearer {token()}'}
    assert api.post('/api/manage/auth/request', headers=headers).status_code == 404
    assert api.post('/api/manage/auth/verify', headers=headers, json={}).status_code == 404


def test_non_admin_cannot_elevate(monkeypatch):
    monkeypatch.setenv('MANAGE_OWNER_USER_ID', str(uuid4()))
    monkeypatch.setattr(manage, 'connection', fake_connection())
    with pytest.raises(HTTPException) as caught:
        manage.elevate(user())
    assert caught.value.status_code == 403
    assert caught.value.detail == manage.NO_ACCESS


def test_admin_without_verified_session_is_sent_to_set_up_two_step(monkeypatch):
    uid = str(uuid4())
    monkeypatch.setenv('MANAGE_OWNER_USER_ID', uid)
    monkeypatch.setattr(manage, 'connection', fake_connection())
    with pytest.raises(HTTPException) as caught:
        manage.elevate(user(uid, aal='aal1', amr=[{'method': 'password', 'timestamp': int(time.time())}]))
    assert caught.value.status_code == 403
    assert caught.value.detail == manage.MFA_SETUP_REQUIRED


@pytest.mark.parametrize('amr', [[{'method': 'password', 'timestamp': int(time.time())}],
                                 [{'method': 'totp', 'timestamp': int(time.time()) - 3600}],
                                 [{'method': 'totp', 'timestamp': 'wrong'}]])
def test_elevate_needs_a_code_from_the_last_five_minutes(monkeypatch, amr):
    uid = str(uuid4())
    monkeypatch.setattr(manage, 'connection', fake_connection(admin_rows={uid}))
    with pytest.raises(HTTPException) as caught:
        manage.elevate(user(uid, amr=amr))
    assert caught.value.status_code == 401
    assert caught.value.detail == manage.RECENT_TOTP_REQUIRED


def test_owner_and_listed_admins_have_access(monkeypatch):
    owner, listed, other = str(uuid4()), str(uuid4()), str(uuid4())
    monkeypatch.setenv('MANAGE_OWNER_USER_ID', owner)
    monkeypatch.setattr(manage, 'connection', fake_connection(admin_rows={listed}))
    assert manage.has_access(user(owner)) is True
    assert manage.has_access(user(listed)) is True
    assert manage.has_access(user(other)) is False
    # A malformed owner setting gives nobody access through it.
    monkeypatch.setenv('MANAGE_OWNER_USER_ID', 'not-a-uuid')
    assert manage.has_access(user(owner)) is False


def test_access_endpoint(api, monkeypatch):
    monkeypatch.setattr(manage, 'has_access', lambda u: True)
    response = api.get('/api/manage/auth/access', headers={'Authorization': f'Bearer {token()}'})
    assert response.status_code == 200
    assert response.json() == {'is_admin': True}
    assert response.headers['cache-control'] == 'no-store'


def test_elevate_rate_limit(api, monkeypatch):
    monkeypatch.setattr(manage, 'elevate', lambda _: {'token': 't', 'expires_at': '2026-12-23T00:00:00Z'})
    headers = {'Authorization': f'Bearer {token()}'}
    for _ in range(10):
        response = api.post('/api/manage/auth/elevate', headers=headers)
        assert response.status_code == 200
        assert response.headers['cache-control'] == 'no-store'
    assert api.post('/api/manage/auth/elevate', headers=headers).status_code == 429


def test_browser_admin_calls_cannot_fall_back_to_machine_key(api, monkeypatch):
    monkeypatch.setattr(manage, 'connection', fake_connection())
    headers = {'Authorization': f'Bearer {token()}', 'x-api-key': os.environ['ADMIN_API_KEY'],
               'x-manage-session': 'session'}
    monkeypatch.setenv('MANAGE_OWNER_USER_ID', str(uuid4()))
    assert api.get('/api/admin/feeds', headers=headers).status_code == 403
    assert api.get('/api/admin/feeds', headers={'x-manage-session': 'bad', 'x-api-key': os.environ['ADMIN_API_KEY']}).status_code == 401


def test_verified_management_auth_reaches_admin_router(api, monkeypatch):
    reached = []

    def accept(auth, token):
        reached.append((auth, token))
    monkeypatch.setattr(manage, 'require_session', accept)
    # Invalid query proves auth dependency passed, without touching live data.
    response = api.get('/api/admin/feeds?page_size=0', headers={'Authorization': 'Bearer user', 'x-manage-session': 'console'})
    assert response.status_code == 422
    assert reached == [('Bearer user', 'console')]


def test_admin_list_needs_a_console_session_not_the_machine_key(api, monkeypatch):
    monkeypatch.setattr(manage, 'list_admins', lambda u: pytest.fail('reached'))
    assert api.get('/api/manage/auth/admins').status_code == 401
    assert api.get('/api/manage/auth/admins', headers={'x-api-key': os.environ['ADMIN_API_KEY']}).status_code == 401


def test_admin_routes_reach_the_service(api, monkeypatch):
    me = user()
    monkeypatch.setattr(manage, 'require_session', lambda auth, token: me)
    calls = []
    monkeypatch.setattr(manage, 'list_admins', lambda u: [])
    monkeypatch.setattr(manage, 'add_admin', lambda u, email: calls.append(email) or {
        'user_id': str(uuid4()), 'email': email, 'owner': False, 'has_mfa': False,
        'created_at': None, 'is_me': False})
    monkeypatch.setattr(manage, 'remove_admin', lambda u, target: calls.append(str(target)))
    headers = {'Authorization': 'Bearer x', 'x-manage-session': 'console'}
    assert api.get('/api/manage/auth/admins', headers=headers).json() == []
    assert api.post('/api/manage/auth/admins', headers=headers, json={'email': 'a@example.com'}).status_code == 201
    assert api.post('/api/manage/auth/admins', headers=headers, json={'email': 'not an email'}).status_code == 422
    target = str(uuid4())
    assert api.delete(f'/api/manage/auth/admins/{target}', headers=headers).status_code == 204
    assert api.delete('/api/manage/auth/admins/not-a-uuid', headers=headers).status_code == 422
    assert calls == ['a@example.com', target]
