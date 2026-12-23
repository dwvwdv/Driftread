from datetime import date, datetime, timedelta, timezone
import hashlib
import re
import secrets

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response
from supabase import Client

from auth import AuthUser, get_current_user
from database import get_client
from rate_limit import rate_limit
from services.consumption import daily_digest, rss_remix

router = APIRouter(prefix="/me", tags=["consumption"])
# The private RSS address has no Authorization header: the token in the path
# is the credential (docs/SECURITY.md #46).
public_router = APIRouter(tags=["consumption"])

_TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{43}$")
# last_used_at is a hint for the owner, not an audit log: one write an hour at
# most, so a reader polling every few minutes doesn't write every time.
_TOUCH_EVERY = timedelta(hours=1)


@router.get("/digest")
def digest(response: Response, day: date | None = Query(None, alias="date"),
                 timezone: str = Query("UTC", max_length=100),
                 limit: int = Query(100, ge=1, le=100),
                 user: AuthUser = Depends(get_current_user),
                 db: Client = Depends(get_client)) -> dict:
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["Vary"] = "Authorization"
    return daily_digest(db, user.id, day, timezone, limit)


@router.get("/rss")
def rss(limit: int = Query(50, ge=1, le=100),
              user: AuthUser = Depends(get_current_user),
              db: Client = Depends(get_client)) -> Response:
    return Response(rss_remix(db, user.id, limit), media_type="application/rss+xml",
                    headers={"Cache-Control": "private, no-store", "Vary": "Authorization"})


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode("ascii")).hexdigest()


@router.get("/rss/link")
def rss_link_status(user: AuthUser = Depends(get_current_user),
                    db: Client = Depends(get_client)) -> dict:
    """Whether the account has a private RSS address. The address itself is
    shown only when it is made; only its hash is kept."""
    result = (db.table("user_rss_links").select("created_at,last_used_at")
              .eq("user_id", user.id).maybe_single().execute())
    row = result.data if result else None
    return {"exists": bool(row), "created_at": row and row.get("created_at"),
            "last_used_at": row and row.get("last_used_at")}


@router.post("/rss/link")
def create_rss_link(response: Response, user: AuthUser = Depends(get_current_user),
                    db: Client = Depends(get_client)) -> dict:
    """Make (or replace) the private RSS address; the old one stops working."""
    token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc).isoformat()
    db.table("user_rss_links").upsert(
        {"user_id": user.id, "token_hash": _hash(token), "created_at": now, "last_used_at": None},
        on_conflict="user_id",
    ).execute()
    response.headers["Cache-Control"] = "no-store"
    return {"token": token, "created_at": now}


@router.delete("/rss/link", status_code=204)
def delete_rss_link(user: AuthUser = Depends(get_current_user),
                    db: Client = Depends(get_client)) -> Response:
    db.table("user_rss_links").delete().eq("user_id", user.id).execute()
    return Response(status_code=204)


@public_router.get("/rss/personal/{token}",
                   dependencies=[Depends(rate_limit("personal-rss", max_requests=30))])
def personal_rss(token: str = Path(..., max_length=64),
                 db: Client = Depends(get_client)) -> Response:
    # Same answer for a malformed and an unknown token.
    if not _TOKEN_RE.fullmatch(token):
        raise HTTPException(status_code=404, detail="Not found")
    result = (db.table("user_rss_links").select("user_id,last_used_at")
              .eq("token_hash", _hash(token)).maybe_single().execute())
    row = result.data if result else None
    if not row:
        raise HTTPException(status_code=404, detail="Not found")
    last = row.get("last_used_at")
    now = datetime.now(timezone.utc)
    try:
        stale = not last or now - datetime.fromisoformat(str(last).replace("Z", "+00:00")) >= _TOUCH_EVERY
    except ValueError:
        stale = True
    if stale:
        (db.table("user_rss_links").update({"last_used_at": now.isoformat()})
         .eq("user_id", row["user_id"]).execute())
    return Response(rss_remix(db, row["user_id"], 50), media_type="application/rss+xml",
                    headers={"Cache-Control": "private, no-store", "X-Robots-Tag": "noindex",
                             "Referrer-Policy": "no-referrer"})

