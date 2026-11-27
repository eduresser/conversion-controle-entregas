from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import User
from app.schemas.delivery import DashboardSummaryResponse, MetadataResponse
from app.services.delivery_service import get_dashboard_summary, get_metadata

router = APIRouter(prefix="/api", tags=["dashboard"])


@router.get("/metadata", response_model=MetadataResponse)
def read_metadata(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MetadataResponse:
    return get_metadata(db=db, current_user=current_user)


@router.get("/dashboard/summary", response_model=DashboardSummaryResponse)
def read_dashboard_summary(
    reference_date: date | None = Query(default=None),
    client_id: int | None = Query(default=None, gt=0),
    squad_id: int | None = Query(default=None, gt=0),
    unassigned_squad_only: bool = Query(default=False),
    assignee_id: int | None = Query(default=None, gt=0),
    delivery_type: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    requested_month: str | None = Query(default=None),
    quality_flag: str | None = Query(default=None),
    search: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardSummaryResponse:
    return get_dashboard_summary(
        db=db,
        current_user=current_user,
        reference_date=reference_date,
        client_id=client_id,
        squad_id=squad_id,
        unassigned_squad_only=unassigned_squad_only,
        assignee_id=assignee_id,
        delivery_type=delivery_type,
        status=status_filter,
        requested_month=requested_month,
        quality_flag=quality_flag,
        search=search,
    )
