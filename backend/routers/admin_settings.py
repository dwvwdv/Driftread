import asyncio
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from supabase import Client

from database import get_client
from routers.admin import require_api_key
from services.feed_discovery import DiscoveryError
from services import runtime_config
from services.settings import AppSetting, get_setting, list_settings, profile_seed_status, save_setting

router = APIRouter(prefix="/admin/settings", tags=["admin", "settings"],
                   dependencies=[Depends(require_api_key)])


class SettingsList(BaseModel):
    settings: list[AppSetting]


class SaveSettingRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    value: dict[str, Any]
    expected_version: int = Field(ge=0)


@router.get("", response_model=SettingsList)
async def read_settings(db: Client = Depends(get_client)) -> SettingsList:
    return SettingsList(settings=await asyncio.to_thread(list_settings, db))


class ProfileSeedStatus(BaseModel):
    enabled_hosts: int
    queued: int
    missing: list[str]


@router.get("/discovery-profile-seeds", response_model=ProfileSeedStatus)
async def read_profile_seed_status(db: Client = Depends(get_client)) -> ProfileSeedStatus:
    """Enabled direction seeds that are not queued yet; see docs/GLOBAL_SETTINGS.md."""
    return ProfileSeedStatus(**await asyncio.to_thread(profile_seed_status, db))


class RuntimeKnob(BaseModel):
    name: str
    kind: str
    group: str
    group_label: str
    label: str
    help: str
    minimum: float | None = None
    maximum: float | None = None
    max_length: int | None = None
    default: Any
    environment: str | None = None
    override: Any = None
    effective: Any


class RuntimeConfig(BaseModel):
    version: int
    knobs: list[RuntimeKnob]


@router.get("/runtime", response_model=RuntimeConfig)
async def read_runtime_config(db: Client = Depends(get_client)) -> RuntimeConfig:
    """Every runtime knob: default, this API process's environment value, the
    stored override and the effective value. See docs/GLOBAL_SETTINGS.md."""
    setting = await asyncio.to_thread(get_setting, db, runtime_config.RUNTIME_OVERRIDES_KEY)
    # Show what is stored, not a cache that may be up to one reload behind.
    runtime_config.set_overrides(runtime_config.validate_overrides(setting.value.get("values") or {}))
    return RuntimeConfig(version=setting.version,
                         knobs=[RuntimeKnob(**row) for row in runtime_config.describe()])


@router.put("/{key}", response_model=AppSetting)
async def update_setting(key: str, body: SaveSettingRequest,
                         db: Client = Depends(get_client)) -> AppSetting:
    try:
        saved = await save_setting(db, key, body.value, body.expected_version)
    except KeyError:
        raise HTTPException(status_code=404, detail="Unknown setting key") from None
    except (ValidationError, ValueError, DiscoveryError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if saved is None:
        raise HTTPException(status_code=409, detail="Setting changed; reload before saving")
    return saved
