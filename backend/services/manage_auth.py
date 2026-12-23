"""Account two-step verification gate for the browser management console.

An account may enter the console when it is an admin (the MANAGE_OWNER_USER_ID
bootstrap owner, or a row in driftread.admin_users) and its Supabase session has
passed the account's own TOTP (aal2), with a code entered in the last five
minutes. That replaces the earlier fixed-recipient Telegram OTP. The elevated
session it issues stays bound to the Supabase session that earned it.

The direct DATABASE_URL connection already used for migrations keeps admin and
session state inaccessible to every Data API role, including service_role.
"""
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import hashlib
import logging
import os
import secrets
from uuid import UUID

import psycopg2
from psycopg2.extras import RealDictCursor
from fastapi import HTTPException

from auth import AuthUser, get_current_user

logger = logging.getLogger(__name__)
TOTP_SECONDS = 300
SESSION_SECONDS = 8 * 60 * 60
NO_ACCESS = "此帳號無後台權限"
MFA_SETUP_REQUIRED = "進入後台需要先在「帳號安全」開啟兩步驟驗證"
RECENT_TOTP_REQUIRED = "請重新輸入驗證器上的代碼再進入後台"


def _ids(user: AuthUser) -> tuple[str, str]:
    try:
        return str(UUID(user.id)), str(UUID(user.session_id or ""))
    except (ValueError, TypeError):
        raise HTTPException(403, NO_ACCESS) from None


def is_owner(user_id: str) -> bool:
    configured = os.getenv("MANAGE_OWNER_USER_ID", "").strip()
    if not configured:
        return False
    try:
        return UUID(configured) == UUID(user_id)
    except (ValueError, TypeError):
        logger.error("MANAGE_OWNER_USER_ID is not a UUID")
        return False


def admin(cur, user: AuthUser) -> tuple[str, str]:
    """The caller's ids when the account is an admin with a verified (aal2) session."""
    uid, sid = _ids(user)
    if not is_owner(uid):
        cur.execute("SELECT 1 FROM driftread.admin_users WHERE user_id=%s", (uid,))
        if not cur.fetchone():
            raise HTTPException(403, NO_ACCESS)
    if user.aal != "aal2":
        raise HTTPException(403, MFA_SETUP_REQUIRED)
    return uid, sid


@contextmanager
def connection():
    dsn = os.getenv("DATABASE_URL", "")
    if not dsn:
        raise HTTPException(503, "後台驗證服務尚未設定")
    conn = None
    try:
        conn = psycopg2.connect(dsn, connect_timeout=5)
        with conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute("SET LOCAL statement_timeout = '5s'")
                cur.execute("SET LOCAL lock_timeout = '3s'")
                yield cur
    except psycopg2.Error:
        # DB diagnostics may contain query parameters (tokens).
        logger.error("Management authentication database operation failed")
        raise HTTPException(503, "後台驗證服務暫時無法使用") from None
    finally:
        if conn is not None:
            conn.close()


def active_auth_session(cur, uid, sid):
    cur.execute("""SELECT 1 FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id
        WHERE s.id=%s AND s.user_id=%s AND u.is_anonymous IS FALSE
          AND (u.banned_until IS NULL OR u.banned_until < now())
          AND (s.not_after IS NULL OR s.not_after > now())""", (sid, uid))
    if not cur.fetchone():
        raise HTTPException(401, "登入已失效，請重新登入")


def has_access(user: AuthUser) -> bool:
    """Whether the account may enter the console at all (ignores its session level)."""
    uid, _ = _ids(user)
    if is_owner(uid):
        return True
    with connection() as cur:
        cur.execute("SELECT 1 FROM driftread.admin_users WHERE user_id=%s", (uid,))
        return cur.fetchone() is not None


def _recent_totp(user: AuthUser, now: datetime) -> bool:
    # amr comes from the verified JWT. Supabase adds a totp entry each time the
    # account verifies a code, so a fresh code moves this timestamp forward.
    return any(isinstance(a, dict) and a.get("method") == "totp"
               and isinstance(a.get("timestamp"), (int, float))
               and 0 <= now.timestamp() - a["timestamp"] <= TOTP_SECONDS
               for a in user.amr)


def elevate(user: AuthUser):
    """Issue an elevated console session for a verified admin session."""
    now = datetime.now(timezone.utc)
    token = secrets.token_urlsafe(32)
    expires = now + timedelta(seconds=SESSION_SECONDS)
    with connection() as cur:
        uid, sid = admin(cur, user)
        if not _recent_totp(user, now):
            raise HTTPException(401, RECENT_TOTP_REQUIRED)
        active_auth_session(cur, uid, sid)
        cur.execute("DELETE FROM driftread.manage_sessions WHERE expires_at <= now()")
        cur.execute("""INSERT INTO driftread.manage_sessions(token_hash,user_id,auth_session_id,expires_at)
            VALUES(%s,%s,%s,%s)""", (hashlib.sha256(token.encode()).hexdigest(), uid, sid, expires))
    return {"token": token, "expires_at": expires.isoformat()}


def require_session(authorization: str | None, token: str | None):
    user = get_current_user(authorization)
    if not token or len(token) > 128:
        raise HTTPException(401, "請先完成後台驗證")
    with connection() as cur:
        uid, sid = admin(cur, user)
        active_auth_session(cur, uid, sid)
        cur.execute("""SELECT 1 FROM driftread.manage_sessions
            WHERE token_hash=%s AND user_id=%s AND auth_session_id=%s AND expires_at>now()""",
            (hashlib.sha256(token.encode()).hexdigest(), uid, sid))
        if not cur.fetchone():
            raise HTTPException(401, "後台驗證已失效，請重新登入")
    return user


def revoke(user: AuthUser, token: str | None):
    # Not admin(): an account whose access was removed can still end its own
    # elevated sessions. The verified Supabase login identifies what to revoke;
    # the browser may have discarded its expired console token already.
    uid, sid = _ids(user)
    with connection() as cur:
        # Delete every elevated session for this login before touching grants:
        # consent holds FOR SHARE on its elevated session until grant creation,
        # so either logout waits and revokes that grant, or consent fails.
        cur.execute("DELETE FROM driftread.manage_sessions WHERE user_id=%s AND auth_session_id=%s",
                    (uid, sid))
        cur.execute("""UPDATE driftread.review_oauth_grants SET revoked_at=coalesce(revoked_at,now())
            WHERE owner_user_id=%s AND auth_session_id=%s""", (uid, sid))
