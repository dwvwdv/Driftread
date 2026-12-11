"""The caller's own keyword mutes for 「我的閱讀」(migration
20261211100000_stream_mute_keywords.sql).

An article whose title contains one of these words (case-insensitive) is left
out of the reading stream and its unread counts. Like folders and per-source
mute, this only changes what the caller sees.

Like every other /me route, isolation is the explicit `user_id` filter on each
query: the service_role client bypasses RLS (see tests/test_me_isolation.py).
"""
from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from supabase import Client

from auth import AuthUser, get_current_user
from database import get_client
from models import MuteKeyword, MuteKeywordCreate

router = APIRouter(prefix="/me", tags=["me"])

MAX_MUTE_KEYWORDS = 50
_COLUMNS = "id, keyword, created_at"


def normalize_keyword(raw: str) -> str:
    """Collapses inner whitespace runs and trims, matching the table's
    keyword = btrim(keyword) check and making "  foo   bar " and "foo bar" the
    same keyword."""
    return " ".join(raw.split())


def without_muted_titles(db: Client, user_id: str, snapshot: dict) -> dict:
    """Drops heat candidates whose title contains one of the caller's mute
    keywords, so the 「我的近期熱度」 view of 「我的閱讀」 hides the same
    articles the timeline does. The timeline filters inside SQL
    (strpos(lower(title), lower(keyword))); the heat ranking is Python over a
    snapshot, so it filters here with the same case-insensitive substring
    rule. History snapshots are filtered at read time with today's keywords."""
    keywords = [row["keyword"].lower() for row in _list(db, user_id)]
    candidates = snapshot.get("candidates") or []
    if not keywords or not candidates:
        return snapshot
    kept = [
        c for c in candidates
        if not any(k in (c.get("title") or "").lower() for k in keywords)
    ]
    return dict(snapshot, candidates=kept)


def _list(db: Client, user_id: str) -> list[dict]:
    rows = (
        db.table("user_mute_keywords")
        .select(_COLUMNS)
        .eq("user_id", user_id)
        .order("created_at")
        .execute()
    )
    return list(rows.data or [])


@router.get("/mute-keywords", response_model=list[MuteKeyword])
def list_mute_keywords(
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> list[MuteKeyword]:
    return [MuteKeyword(**row) for row in _list(db, user.id)]


@router.post("/mute-keywords", response_model=MuteKeyword, status_code=201)
def add_mute_keyword(
    body: MuteKeywordCreate,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> MuteKeyword:
    keyword = normalize_keyword(body.keyword)
    if not keyword:
        raise HTTPException(status_code=422, detail="關鍵字不可空白")
    existing = _list(db, user.id)
    if any(row["keyword"].lower() == keyword.lower() for row in existing):
        raise HTTPException(status_code=409, detail="已經有這個關鍵字")
    if len(existing) >= MAX_MUTE_KEYWORDS:
        raise HTTPException(status_code=400, detail=f"最多只能設定 {MAX_MUTE_KEYWORDS} 個關鍵字")
    # A concurrent duplicate still hits the unique index and becomes a 409
    # through the shared database error handler.
    rows = (
        db.table("user_mute_keywords")
        .insert({"user_id": user.id, "keyword": keyword})
        .execute()
    )
    if not rows.data:
        raise HTTPException(status_code=500, detail="Keyword was not saved")
    return MuteKeyword(**rows.data[0])


@router.delete("/mute-keywords/{keyword_id}", status_code=204)
def remove_mute_keyword(
    keyword_id: UUID,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> None:
    db.table("user_mute_keywords").delete().eq("user_id", user.id).eq(
        "id", str(keyword_id)
    ).execute()
