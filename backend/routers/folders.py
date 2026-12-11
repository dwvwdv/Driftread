"""The caller's own folders for grouping subscriptions (TODO.md P2
「資料夾與來源控制」, migration 20261211010000_user_folders.sql).

One subscription sits in at most one folder (user_feeds.folder_id); a
subscription without one is 未分類. Moving a subscription between folders goes
through PATCH /me/feeds/{feed_id} (routers/me.py), next to its custom title
and mute state.

Like every other /me route, isolation is the explicit `user_id` filter on each
query: the service_role client bypasses RLS (see tests/test_me_isolation.py).
"""
from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from supabase import Client

from auth import AuthUser, get_current_user
from database import get_client
from models import UserFolder, UserFolderCreate, UserFolderOrder, UserFolderUpdate

router = APIRouter(prefix="/me", tags=["me"])

MAX_FOLDERS = 100
_COLUMNS = "id, name, position, created_at"


def normalize_folder_name(name: str) -> str:
    """Collapses inner whitespace runs and trims, so "  Tech   news " and
    "Tech news" are the same folder (the unique index compares
    lower(btrim(name)))."""
    return " ".join(name.split())


def folder_key(name: str) -> str:
    return normalize_folder_name(name).lower()


def list_user_folders(db: Client, user_id: str) -> list[dict]:
    rows = (
        db.table("user_folders")
        .select(_COLUMNS)
        .eq("user_id", user_id)
        .order("position")
        .order("created_at")
        .execute()
    )
    return list(rows.data or [])


def create_user_folder(db: Client, user_id: str, name: str, existing: list[dict]) -> dict:
    """Inserts one folder after the caller's last one. `existing` is the
    caller's current folder list, used for the limit and the duplicate-name
    check; the unique index still turns a concurrent duplicate into a 409."""
    if len(existing) >= MAX_FOLDERS:
        raise HTTPException(status_code=400, detail=f"最多只能建立 {MAX_FOLDERS} 個資料夾")
    position = max((row.get("position") or 0 for row in existing), default=-1) + 1
    rows = (
        db.table("user_folders")
        .insert({"user_id": user_id, "name": name, "position": position})
        .execute()
    )
    if not rows.data:
        raise HTTPException(status_code=500, detail="Folder was not created")
    return rows.data[0]


def _clean_name(raw: str) -> str:
    name = normalize_folder_name(raw)
    if not name:
        raise HTTPException(status_code=422, detail="資料夾名稱不可空白")
    return name


def _require_folder(db: Client, user_id: str, folder_id: UUID) -> dict:
    row = (
        db.table("user_folders")
        .select(_COLUMNS)
        .eq("user_id", user_id)
        .eq("id", str(folder_id))
        .maybe_single()
        .execute()
    )
    if not row or not row.data:
        raise HTTPException(status_code=404, detail="Folder not found")
    return row.data


@router.get("/folders", response_model=list[UserFolder])
def list_folders(
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> list[UserFolder]:
    return [UserFolder(**row) for row in list_user_folders(db, user.id)]


@router.post("/folders", response_model=UserFolder, status_code=201)
def create_folder(
    body: UserFolderCreate,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> UserFolder:
    name = _clean_name(body.name)
    existing = list_user_folders(db, user.id)
    if any(folder_key(row["name"]) == name.lower() for row in existing):
        raise HTTPException(status_code=409, detail="已有同名資料夾")
    return UserFolder(**create_user_folder(db, user.id, name, existing))


@router.patch("/folders/{folder_id}", response_model=UserFolder)
def rename_folder(
    folder_id: UUID,
    body: UserFolderUpdate,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> UserFolder:
    name = _clean_name(body.name)
    current = _require_folder(db, user.id, folder_id)
    others = [row for row in list_user_folders(db, user.id) if row["id"] != current["id"]]
    if any(folder_key(row["name"]) == name.lower() for row in others):
        raise HTTPException(status_code=409, detail="已有同名資料夾")
    db.table("user_folders").update({"name": name}, returning="minimal").eq(
        "user_id", user.id
    ).eq("id", str(folder_id)).execute()
    return UserFolder(**{**current, "name": name})


@router.put("/folders/order", response_model=list[UserFolder])
def reorder_folders(
    body: UserFolderOrder,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> list[UserFolder]:
    """Takes the caller's whole folder list in its new order. A list that
    leaves a folder out, repeats one or names someone else's is a 400, so two
    tabs reordering at once can't leave positions half from each."""
    existing = {row["id"]: row for row in list_user_folders(db, user.id)}
    requested = [str(folder_id) for folder_id in body.folder_ids]
    if len(set(requested)) != len(requested) or set(requested) != set(existing):
        raise HTTPException(status_code=400, detail="資料夾清單已變動，請重新整理後再排序")
    for position, folder_id in enumerate(requested):
        if existing[folder_id].get("position") == position:
            continue
        db.table("user_folders").update({"position": position}, returning="minimal").eq(
            "user_id", user.id
        ).eq("id", folder_id).execute()
    return [UserFolder(**{**existing[fid], "position": pos}) for pos, fid in enumerate(requested)]


@router.delete("/folders/{folder_id}", status_code=204)
def delete_folder(
    folder_id: UUID,
    user: AuthUser = Depends(get_current_user),
    db: Client = Depends(get_client),
) -> None:
    """Deletes the folder only. Its subscriptions stay and go back to 未分類
    (the foreign key is ON DELETE SET NULL (folder_id))."""
    db.table("user_folders").delete().eq("user_id", user.id).eq(
        "id", str(folder_id)
    ).execute()
