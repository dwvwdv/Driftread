from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Response
from pydantic import BaseModel, Field

from auth import AuthUser, get_current_user
from rate_limit import rate_limit
from services import manage_auth

router = APIRouter(prefix="/manage/auth", tags=["manage"])


class AccessResponse(BaseModel):
    is_admin: bool


class AdminAccount(BaseModel):
    user_id: str
    email: str | None
    owner: bool
    has_mfa: bool
    created_at: datetime | None
    is_me: bool


class AddAdmin(BaseModel):
    email: str = Field(min_length=3, max_length=320, pattern=r"^[^\s@]+@[^\s@]+$")


def console_user(authorization: str | None = Header(default=None),
                 x_manage_session: str | None = Header(default=None)) -> AuthUser:
    # Browser console only: the machine ADMIN_API_KEY cannot change who is an admin.
    return manage_auth.require_session(authorization, x_manage_session)


def no_store(response: Response):
    response.headers["Cache-Control"] = "no-store"


@router.get("/access", response_model=AccessResponse,
            dependencies=[Depends(rate_limit("manage_access", 30)), Depends(no_store)])
def access(user: AuthUser = Depends(get_current_user)):
    """Whether to offer the console entry in the reader-facing app."""
    return AccessResponse(is_admin=manage_auth.has_access(user))


@router.post("/elevate", dependencies=[Depends(rate_limit("manage_elevate", 10)), Depends(no_store)])
def elevate(user: AuthUser = Depends(get_current_user)):
    """Enter the console: admin account, aal2 session and a code from the last five minutes."""
    return manage_auth.elevate(user)


@router.post("/logout", status_code=204, dependencies=[Depends(no_store)])
def logout(user: AuthUser = Depends(get_current_user), x_manage_session: str | None = Header(default=None)):
    manage_auth.revoke(user, x_manage_session)


@router.get("/admins", response_model=list[AdminAccount], dependencies=[Depends(no_store)])
def admins(user: AuthUser = Depends(console_user)):
    return manage_auth.list_admins(user)


@router.post("/admins", response_model=AdminAccount, status_code=201,
             dependencies=[Depends(rate_limit("manage_admins", 20)), Depends(no_store)])
def add_admin(body: AddAdmin, user: AuthUser = Depends(console_user)):
    return manage_auth.add_admin(user, body.email)


@router.delete("/admins/{user_id}", status_code=204,
               dependencies=[Depends(rate_limit("manage_admins", 20)), Depends(no_store)])
def remove_admin(user_id: UUID, user: AuthUser = Depends(console_user)):
    manage_auth.remove_admin(user, user_id)
