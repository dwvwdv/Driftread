"""An account with two-step verification on cannot use a password-only session."""
from __future__ import annotations

import logging
import os
import time
from uuid import uuid4

import jwt
import psycopg2
import pytest
from fastapi import HTTPException

import auth
from services import mfa

os.environ.setdefault("SUPABASE_JWT_SECRET", "test-jwt-secret-please-change-and-make-32-bytes-long")
UID = "6f1c2a3e-7d4b-4c11-9a22-1234567890ab"


def _token(aal: str | None = "aal1", user_id: str = UID) -> str:
    payload = {
        "sub": user_id,
        "aud": "authenticated",
        "exp": int(time.time()) + 3600,
        "is_anonymous": False,
        "session_id": str(uuid4()),
    }
    if aal is not None:
        payload["aal"] = aal
    return jwt.encode(payload, os.environ["SUPABASE_JWT_SECRET"], algorithm="HS256")


def _factors(monkeypatch, value):
    calls = []

    def lookup(user_id):
        calls.append(user_id)
        if isinstance(value, Exception):
            raise value
        return value

    monkeypatch.setattr(auth, "_has_verified_factor", lookup)
    return calls


def test_password_only_session_is_refused_once_the_account_has_a_factor(monkeypatch):
    _factors(monkeypatch, True)
    with pytest.raises(HTTPException) as caught:
        auth.get_current_user(f"Bearer {_token('aal1')}")
    assert caught.value.status_code == 401
    assert caught.value.detail == auth.MFA_REQUIRED_DETAIL
    assert caught.value.headers == {"X-Driftread-Auth": "mfa-required"}
    # A token without the claim is treated the same as aal1.
    with pytest.raises(HTTPException):
        auth.get_current_user(f"Bearer {_token(None)}")


def test_verified_session_skips_the_lookup(monkeypatch):
    calls = _factors(monkeypatch, True)
    user = auth.get_current_user(f"Bearer {_token('aal2')}")
    assert user.id == UID and user.aal == "aal2"
    assert calls == []


def test_account_without_factors_keeps_password_sessions(monkeypatch):
    calls = _factors(monkeypatch, False)
    user = auth.get_current_user(f"Bearer {_token('aal1')}")
    assert user.aal == "aal1"
    assert calls == [UID]


def test_lookup_outage_fails_closed_but_optional_auth_reads_as_signed_out(monkeypatch):
    _factors(monkeypatch, mfa._unavailable())
    with pytest.raises(HTTPException) as caught:
        auth.get_current_user(f"Bearer {_token('aal1')}")
    assert caught.value.status_code == 503
    assert auth.get_optional_user(f"Bearer {_token('aal1')}") is None


def test_optional_auth_treats_an_unverified_session_as_signed_out(monkeypatch):
    _factors(monkeypatch, True)
    assert auth.get_optional_user(f"Bearer {_token('aal1')}") is None
    assert auth.get_optional_user(f"Bearer {_token('aal2')}").id == UID


def test_me_endpoint_returns_the_mfa_answer(client, monkeypatch):
    _factors(monkeypatch, True)
    c, _ = client
    response = c.get("/api/me/feeds", headers={"Authorization": f"Bearer {_token('aal1')}"})
    assert response.status_code == 401
    assert response.json()["detail"] == auth.MFA_REQUIRED_DETAIL
    assert response.headers["X-Driftread-Auth"] == "mfa-required"


def test_lookup_is_cached_per_account(monkeypatch):
    queries = []
    monkeypatch.setattr(mfa, "_query", lambda user_id: queries.append(user_id) or True)
    assert mfa.has_verified_factor(UID) is True
    assert mfa.has_verified_factor(UID.upper()) is True
    assert queries == [UID]
    mfa.forget(UID)
    mfa.has_verified_factor(UID)
    assert queries == [UID, UID]


def test_lookup_without_database_url_fails_closed(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with pytest.raises(HTTPException) as caught:
        mfa.has_verified_factor(UID)
    assert caught.value.status_code == 503


def test_lookup_error_keeps_driver_text_out_of_logs(monkeypatch, caplog):
    monkeypatch.setenv("DATABASE_URL", "postgresql://secret-host.invalid/db")

    def fail(*args, **kwargs):
        raise psycopg2.OperationalError("could not connect to secret-host.invalid")

    monkeypatch.setattr(mfa.psycopg2, "connect", fail)
    with caplog.at_level(logging.ERROR), pytest.raises(HTTPException) as caught:
        mfa.has_verified_factor(UID)
    assert caught.value.status_code == 503
    assert "secret-host" not in caplog.text
    assert "secret-host" not in str(caught.value.detail)


def test_bad_subject_is_rejected_before_any_query(monkeypatch):
    monkeypatch.setattr(mfa, "_query", lambda user_id: pytest.fail("queried"))
    with pytest.raises(HTTPException) as caught:
        mfa.has_verified_factor("not-a-uuid")
    assert caught.value.status_code == 401


@pytest.fixture
def factors_db(monkeypatch):
    dsn = os.getenv("DRIFTREAD_TEST_DATABASE_URL")
    if not dsn:
        pytest.skip("DRIFTREAD_TEST_DATABASE_URL not set")
    monkeypatch.setenv("DATABASE_URL", dsn)
    with psycopg2.connect(dsn) as conn, conn.cursor() as cur:
        cur.execute("CREATE SCHEMA IF NOT EXISTS auth")
        cur.execute("""CREATE TABLE IF NOT EXISTS auth.mfa_factors(
            id uuid PRIMARY KEY, user_id uuid NOT NULL, status text NOT NULL)""")
    conn.close()
    yield dsn
    with psycopg2.connect(dsn) as conn, conn.cursor() as cur:
        cur.execute("DELETE FROM auth.mfa_factors WHERE user_id=%s", (UID,))
    conn.close()


def test_reads_only_verified_factors_from_postgres(factors_db):
    assert mfa._query(UID) is False
    with psycopg2.connect(factors_db) as conn, conn.cursor() as cur:
        cur.execute("INSERT INTO auth.mfa_factors VALUES(%s,%s,'unverified')", (str(uuid4()), UID))
    conn.close()
    assert mfa._query(UID) is False
    with psycopg2.connect(factors_db) as conn, conn.cursor() as cur:
        cur.execute("INSERT INTO auth.mfa_factors VALUES(%s,%s,'verified')", (str(uuid4()), UID))
    conn.close()
    assert mfa._query(UID) is True
