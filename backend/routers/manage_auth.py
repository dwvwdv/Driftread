from fastapi import APIRouter, Depends, Header, Response
from pydantic import BaseModel

from auth import AuthUser, get_current_user
from rate_limit import rate_limit
from services import manage_auth

router = APIRouter(prefix="/manage/auth", tags=["manage"])


class AccessResponse(BaseModel):
    is_admin: bool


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
