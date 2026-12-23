"""Exercise real transactions, admin lookups and restricted grants."""
from pathlib import Path
import time
from uuid import UUID, uuid4

from fastapi import HTTPException
import psycopg2
import pytest

from auth import AuthUser
from services import manage_auth as manage
from tests.test_postgres_lifecycle import pg_database


@pytest.fixture
def setup(pg_database, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", pg_database)
    uid, sid = str(uuid4()), str(uuid4())
    monkeypatch.setenv("MANAGE_OWNER_USER_ID", uid)
    with psycopg2.connect(pg_database) as conn:
        with conn.cursor() as cur:
            cur.execute((Path(__file__).parent / "sql/test_manage_auth.sql").read_text())
            cur.execute("INSERT INTO auth.users(id) VALUES(%s)", (uid,))
            cur.execute("INSERT INTO auth.sessions(id,user_id) VALUES(%s,%s)", (sid, uid))
    conn.close()
    return AuthUser(uid, session_id=sid, aal="aal2", amr=[{"method":"totp","timestamp":int(time.time())}])


def query(statement, params=()):
    with manage.connection() as cur:
        cur.execute(statement, params)
        return cur.fetchall() if cur.description else None


def test_elevated_session_is_bound_to_its_supabase_session(setup, monkeypatch):
    user = setup
    result = manage.elevate(user)
    monkeypatch.setattr(manage, "get_current_user", lambda _: user)
    assert manage.require_session("Bearer signed", result["token"]).id == user.id
    assert query("SELECT token_hash FROM driftread.manage_sessions WHERE user_id=%s", (user.id,))[0]["token_hash"] != result["token"]
    user.session_id = str(uuid4())
    with pytest.raises(HTTPException):
        manage.require_session("Bearer signed", result["token"])


def test_session_stops_working_when_it_is_no_longer_verified(setup, monkeypatch):
    result = manage.elevate(setup)
    monkeypatch.setattr(manage, "get_current_user", lambda _: setup)
    setup.aal = "aal1"
    with pytest.raises(HTTPException) as exc:
        manage.require_session("Bearer signed", result["token"])
    assert exc.value.status_code == 403


def test_listed_admin_and_removal(setup, monkeypatch):
    other_uid, other_sid = str(uuid4()), str(uuid4())
    query("INSERT INTO auth.users(id) VALUES(%s)", (other_uid,))
    query("INSERT INTO auth.sessions(id,user_id) VALUES(%s,%s)", (other_sid, other_uid))
    other = AuthUser(other_uid, session_id=other_sid, aal="aal2",
                     amr=[{"method": "totp", "timestamp": int(time.time())}])
    with pytest.raises(HTTPException) as exc:
        manage.elevate(other)
    assert exc.value.status_code == 403
    assert manage.has_access(other) is False
    query("INSERT INTO driftread.admin_users(user_id,created_by) VALUES(%s,%s)", (other_uid, setup.id))
    assert manage.has_access(other) is True
    token = manage.elevate(other)["token"]
    monkeypatch.setattr(manage, "get_current_user", lambda _: other)
    assert manage.require_session("Bearer signed", token).id == other_uid
    query("DELETE FROM driftread.admin_users WHERE user_id=%s", (other_uid,))
    with pytest.raises(HTTPException) as exc:
        manage.require_session("Bearer signed", token)
    assert exc.value.status_code == 403
    # A removed admin can still end its own sessions.
    manage.revoke(other, token)
    assert not query("SELECT 1 FROM driftread.manage_sessions WHERE user_id=%s", (other_uid,))


def test_expiry_and_revocation_fail_closed(setup, monkeypatch):
    result = manage.elevate(setup)
    monkeypatch.setattr(manage, "get_current_user", lambda _: setup)
    query("UPDATE driftread.manage_sessions SET expires_at=now()-interval '1 second' WHERE user_id=%s", (setup.id,))
    with pytest.raises(HTTPException):
        manage.require_session("Bearer signed", result["token"])
    query("UPDATE driftread.manage_sessions SET expires_at=now()+interval '1 hour' WHERE user_id=%s", (setup.id,))
    manage.revoke(setup, result["token"])
    with pytest.raises(HTTPException):
        manage.require_session("Bearer signed", result["token"])


def test_auth_session_revocation(setup, monkeypatch):
    token = manage.elevate(setup)["token"]
    query("DELETE FROM auth.sessions WHERE id=%s", (setup.session_id,))
    monkeypatch.setattr(manage, "get_current_user", lambda _: setup)
    with pytest.raises(HTTPException) as exc:
        manage.require_session("Bearer signed", token)
    assert exc.value.status_code == 401
    with pytest.raises(HTTPException) as exc:
        manage.elevate(setup)
    assert exc.value.status_code == 401


def test_management_tables_not_accessible_to_data_api_roles(setup):
    for table in ['manage_login_state', 'manage_sessions', 'admin_users']:
        for role in ['anon', 'authenticated', 'service_role']:
            assert not query("SELECT has_table_privilege(%s,%s,'SELECT,INSERT,UPDATE,DELETE') AS allowed", (role, f'driftread.{table}'))[0]['allowed']
        assert query("SELECT relrowsecurity FROM pg_class WHERE oid=%s::regclass", (f'driftread.{table}',))[0]['relrowsecurity']
    for name in ['20261012020000_manage_telegram_auth.sql', '20261223140000_admin_accounts.sql']:
        query((Path(__file__).parents[1] / 'migrations' / name).read_text())  # ledger-independent rerun


def _account(email, anonymous=False):
    uid = str(uuid4())
    query("INSERT INTO auth.users(id,email,is_anonymous) VALUES(%s,%s,%s)", (uid, email, anonymous))
    return uid


def test_admin_list_add_and_remove(setup):
    query("UPDATE auth.users SET email='owner@example.com' WHERE id=%s", (setup.id,))
    query("INSERT INTO auth.mfa_factors VALUES(%s,%s,'verified')", (str(uuid4()), setup.id))
    listed = manage.list_admins(setup)
    assert [(a["email"], a["owner"], a["has_mfa"], a["is_me"]) for a in listed] == [
        ("owner@example.com", True, True, True)]

    helper = _account("Helper@Example.com")
    added = manage.add_admin(setup, " helper@example.COM ")
    assert added["user_id"] == helper and added["has_mfa"] is False
    assert str(query("SELECT created_by FROM driftread.admin_users WHERE user_id=%s", (helper,))[0]["created_by"]) == setup.id
    assert [a["email"] for a in manage.list_admins(setup)] == ["owner@example.com", "Helper@Example.com"]

    for email, status in [("helper@example.com", 409), ("owner@example.com", 409), ("nobody@example.com", 404)]:
        with pytest.raises(HTTPException) as exc:
            manage.add_admin(setup, email)
        assert exc.value.status_code == status
    _account("guest@example.com", anonymous=True)
    with pytest.raises(HTTPException) as exc:
        manage.add_admin(setup, "guest@example.com")
    assert exc.value.status_code == 404

    manage.remove_admin(setup, UUID(helper))
    assert [a["email"] for a in manage.list_admins(setup)] == ["owner@example.com"]
    with pytest.raises(HTTPException) as exc:
        manage.remove_admin(setup, UUID(helper))
    assert exc.value.status_code == 404


def test_owner_and_self_cannot_be_removed(setup):
    with pytest.raises(HTTPException) as exc:
        manage.remove_admin(setup, UUID(setup.id))
    assert exc.value.status_code == 400
    helper = _account("helper@example.com")
    query("INSERT INTO driftread.admin_users(user_id) VALUES(%s)", (helper,))
    me = AuthUser(helper, session_id=str(uuid4()), aal="aal2")
    with pytest.raises(HTTPException) as exc:
        manage.remove_admin(me, UUID(helper))
    assert exc.value.status_code == 400


def test_removing_an_admin_ends_its_console_sessions(setup, monkeypatch):
    helper, helper_sid = _account("helper@example.com"), str(uuid4())
    query("INSERT INTO auth.sessions(id,user_id) VALUES(%s,%s)", (helper_sid, helper))
    query("INSERT INTO driftread.admin_users(user_id) VALUES(%s)", (helper,))
    other = AuthUser(helper, session_id=helper_sid, aal="aal2",
                     amr=[{"method": "totp", "timestamp": int(time.time())}])
    manage.elevate(other)
    manage.remove_admin(setup, UUID(helper))
    assert not query("SELECT 1 FROM driftread.manage_sessions WHERE user_id=%s", (helper,))

