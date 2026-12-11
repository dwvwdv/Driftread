"""Database maintenance: capacity plan, manual VACUUM, gated VACUUM FULL (#120)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict
from supabase import Client

from database import get_client
from routers.admin import require_api_key
from services.db_maintenance import (
    Action,
    FullVacuumDisabled,
    MaintenanceBusy,
    MaintenancePlan,
    MaintenanceRun,
    MaintenanceUnavailable,
    NotEligible,
    TableName,
    maintenance_plan,
    start_run,
)

router = APIRouter(prefix="/admin/maintenance", tags=["admin", "maintenance"])


class MaintenanceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    table: TableName
    action: Action


@router.get("/plan", response_model=MaintenancePlan, dependencies=[Depends(require_api_key)])
async def get_plan(
    measure: bool = Query(False),
    db: Client = Depends(get_client),
) -> MaintenancePlan:
    """Catalog statistics by default; `measure=true` runs pgstattuple_approx."""
    return await maintenance_plan(db, measure=measure)


@router.post("/runs", response_model=MaintenanceRun, status_code=202,
             dependencies=[Depends(require_api_key)])
async def post_run(body: MaintenanceRequest, db: Client = Depends(get_client)) -> MaintenanceRun:
    """Start one VACUUM in the background; poll the plan for its outcome."""
    try:
        return await start_run(db, body.table, body.action)
    except MaintenanceUnavailable:
        raise HTTPException(503, "資料庫維護需要設定 DATABASE_URL") from None
    except FullVacuumDisabled:
        # Not 403: the admin UI treats 401/403 as an expired login.
        raise HTTPException(409, {"message": "VACUUM FULL 未啟用（DB_VACUUM_FULL_ENABLED）",
                                  "reasons": ["full_vacuum_disabled"]}) from None
    except MaintenanceBusy:
        raise HTTPException(409, {"message": "已有維護作業執行中", "reasons": ["busy"]}) from None
    except NotEligible as exc:
        raise HTTPException(409, {"message": "未達 VACUUM FULL 執行條件", "reasons": exc.reasons}) from None
