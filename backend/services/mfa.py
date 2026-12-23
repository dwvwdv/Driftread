"""Whether an account has a verified second factor (Supabase Auth MFA).

An account that turned on two-step verification must use it to reach its data:
a password-only session (JWT ``aal`` = ``aal1``) is refused once the account has
a verified factor. The JWT does not say whether factors exist, so this reads
``auth.mfa_factors`` over the direct DATABASE_URL connection, cached briefly per
account. See docs/SECURITY.md 的「目前的防線總覽」.
"""
from __future__ import annotations

import logging
import os
import threading
import time
from uuid import UUID

import psycopg2
from fastapi import HTTPException, status

logger = logging.getLogger(__name__)

CACHE_SECONDS = 30
_CACHE_LIMIT = 10_000
_cache: dict[str, tuple[float, bool]] = {}
_lock = threading.Lock()


def _unavailable() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="暫時無法驗證登入，請稍後再試",
        headers={"Retry-After": "5"},
    )


def _query(user_id: str) -> bool:
    dsn = os.getenv("DATABASE_URL", "")
    if not dsn:
        # Required in every deployment (README). Without it a second factor
        # cannot be checked, and an unchecked factor must not count as absent.
        logger.error("DATABASE_URL is not set; cannot check two-step verification")
        raise _unavailable()
    conn = None
    try:
        conn = psycopg2.connect(dsn, connect_timeout=5)
        with conn, conn.cursor() as cur:
            cur.execute("SET LOCAL statement_timeout = '3s'")
            cur.execute(
                "SELECT EXISTS(SELECT 1 FROM auth.mfa_factors "
                "WHERE user_id=%s AND status='verified')",
                (user_id,),
            )
            return bool(cur.fetchone()[0])
    except psycopg2.Error:
        # Driver messages can carry the DSN host; keep them out of the log.
        logger.error("Two-step verification lookup failed")
        raise _unavailable() from None
    finally:
        if conn is not None:
            conn.close()


def has_verified_factor(user_id: str) -> bool:
    try:
        key = str(UUID(user_id))
    except (ValueError, TypeError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token subject") from None
    now = time.monotonic()
    with _lock:
        cached = _cache.get(key)
        if cached and cached[0] > now:
            return cached[1]
    result = _query(key)
    with _lock:
        if len(_cache) >= _CACHE_LIMIT:
            _cache.clear()
        _cache[key] = (now + CACHE_SECONDS, result)
    return result


def forget(user_id: str) -> None:
    """Drop the cached answer, e.g. right after the account changed its factors."""
    with _lock:
        _cache.pop(user_id, None)


def clear_cache() -> None:
    with _lock:
        _cache.clear()
