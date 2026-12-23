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


# ── Admin list ──────────────────────────────────────────────────────────────
# Callers have already passed require_session(): only an admin in a verified
# console session reaches these. Emails come from auth.users and are shown only
# to admins.

_HAS_MFA = """EXISTS(SELECT 1 FROM auth.mfa_factors f
    WHERE f.user_id=u.id AND f.status='verified')"""


def _owner_id() -> str | None:
    configured = os.getenv("MANAGE_OWNER_USER_ID", "").strip()
    try:
        return str(UUID(configured)) if configured else None
    except (ValueError, TypeError):
        return None


def list_admins(user: AuthUser) -> list[dict]:
    owner = _owner_id()
    me = str(UUID(user.id))
    result: list[dict] = []
    with connection() as cur:
        if owner:
            cur.execute(f"SELECT u.id, u.email, {_HAS_MFA} AS has_mfa FROM auth.users u WHERE u.id=%s",
                        (owner,))
            row = cur.fetchone()
            if row:
                result.append({"user_id": str(row["id"]), "email": row["email"], "owner": True,
                               "has_mfa": row["has_mfa"], "created_at": None, "is_me": owner == me})
        cur.execute(f"""SELECT u.id, u.email, {_HAS_MFA} AS has_mfa, a.created_at
            FROM driftread.admin_users a JOIN auth.users u ON u.id=a.user_id
            ORDER BY a.created_at, u.email""")
        for row in cur.fetchall():
            uid = str(row["id"])
            if uid == owner:
                continue
            result.append({"user_id": uid, "email": row["email"], "owner": False,
                           "has_mfa": row["has_mfa"], "created_at": row["created_at"], "is_me": uid == me})
    return result


def add_admin(user: AuthUser, email: str) -> dict:
    owner = _owner_id()
    with connection() as cur:
        cur.execute("""SELECT id, email FROM auth.users
            WHERE lower(email)=lower(%s) AND is_anonymous IS FALSE""", (email.strip(),))
        rows = cur.fetchall()
        if len(rows) != 1:
            raise HTTPException(404, "找不到這個 Email 的帳號")
        target = str(rows[0]["id"])
        if target == owner:
            raise HTTPException(409, "這個帳號已經是管理員")
        cur.execute("""INSERT INTO driftread.admin_users(user_id, created_by) VALUES(%s,%s)
            ON CONFLICT (user_id) DO NOTHING RETURNING created_at""", (target, str(UUID(user.id))))
        row = cur.fetchone()
        if not row:
            raise HTTPException(409, "這個帳號已經是管理員")
        cur.execute(f"SELECT {_HAS_MFA} AS has_mfa FROM auth.users u WHERE u.id=%s", (target,))
        has_mfa = cur.fetchone()["has_mfa"]
    return {"user_id": target, "email": rows[0]["email"], "owner": False, "has_mfa": has_mfa,
            "created_at": row["created_at"], "is_me": False}


def remove_admin(user: AuthUser, target: UUID) -> None:
    target_id = str(target)
    if target_id == _owner_id():
        raise HTTPException(400, "固定管理員由 MANAGE_OWNER_USER_ID 設定，不能在這裡移除")
    if target_id == str(UUID(user.id)):
        raise HTTPException(400, "不能移除自己的後台權限")
    with connection() as cur:
        cur.execute("DELETE FROM driftread.admin_users WHERE user_id=%s RETURNING user_id", (target_id,))
        if not cur.fetchone():
            raise HTTPException(404, "這個帳號不是管理員")
        # Every console request re-checks the list, but an issued source-review
        # OAuth grant is checked against its Supabase session only, so end both.
        cur.execute("DELETE FROM driftread.manage_sessions WHERE user_id=%s", (target_id,))
        cur.execute("""UPDATE driftread.review_oauth_grants SET revoked_at=now()
            WHERE owner_user_id=%s AND revoked_at IS NULL""", (target_id,))
