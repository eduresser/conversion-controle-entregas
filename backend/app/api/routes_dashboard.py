from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_analyst
from app.core.database import get_db
from app.models.entities import User
from app.schemas.delivery import (
    DashboardClientSortByLiteral,
    DashboardSummaryResponse,
    MetadataResponse,
    PaginatedClientSummariesResponse,
    SortDirectionLiteral,
)
from app.services.delivery_service import (
    get_dashboard_summary,
    get_metadata,
    list_dashboard_clients,
)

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
    client_ids: str | None = Query(default=None),
    squad_id: int | None = Query(default=None, gt=0),
    squad_ids: str | None = Query(default=None),
    unassigned_squad_only: bool = Query(default=False),
    assignee_id: int | None = Query(default=None, gt=0),
    assignee_ids: str | None = Query(default=None),
    delivery_type: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    requested_month: str | None = Query(default=None),
    requested_from: date | None = Query(default=None),
    requested_to: date | None = Query(default=None),
    due_from: date | None = Query(default=None),
    due_to: date | None = Query(default=None),
    revisions_min: int | None = Query(default=None, ge=0),
    revisions_max: int | None = Query(default=None, ge=0),
    id_min: int | None = Query(default=None, ge=1),
    id_max: int | None = Query(default=None, ge=1),
    id_search: str | None = Query(default=None),
    title_search: str | None = Query(default=None),
    has_delivery_url: bool | None = Query(default=None),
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
        client_ids=client_ids,
        squad_id=squad_id,
        squad_ids=squad_ids,
        unassigned_squad_only=unassigned_squad_only,
        assignee_id=assignee_id,
        assignee_ids=assignee_ids,
        delivery_type=delivery_type,
        status=status_filter,
        requested_month=requested_month,
        requested_from=requested_from,
        requested_to=requested_to,
        due_from=due_from,
        due_to=due_to,
        revisions_min=revisions_min,
        revisions_max=revisions_max,
        id_min=id_min,
        id_max=id_max,
        id_search=id_search,
        title_search=title_search,
        has_delivery_url=has_delivery_url,
        quality_flag=quality_flag,
        search=search,
    )


@router.get("/dashboard/clients", response_model=PaginatedClientSummariesResponse)
def read_dashboard_clients(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    reference_date: date | None = Query(default=None),
    client_id: int | None = Query(default=None, gt=0),
    client_ids: str | None = Query(default=None),
    squad_id: int | None = Query(default=None, gt=0),
    squad_ids: str | None = Query(default=None),
    unassigned_squad_only: bool = Query(default=False),
    assignee_id: int | None = Query(default=None, gt=0),
    assignee_ids: str | None = Query(default=None),
    delivery_type: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    requested_month: str | None = Query(default=None),
    requested_from: date | None = Query(default=None),
    requested_to: date | None = Query(default=None),
    due_from: date | None = Query(default=None),
    due_to: date | None = Query(default=None),
    revisions_min: int | None = Query(default=None, ge=0),
    revisions_max: int | None = Query(default=None, ge=0),
    id_min: int | None = Query(default=None, ge=1),
    id_max: int | None = Query(default=None, ge=1),
    id_search: str | None = Query(default=None),
    title_search: str | None = Query(default=None),
    has_delivery_url: bool | None = Query(default=None),
    quality_flag: str | None = Query(default=None),
    search: str | None = Query(default=None),
    table_client_ids: str | None = Query(default=None),
    table_client_search: str | None = Query(default=None),
    open_min: int | None = Query(default=None, ge=0),
    open_max: int | None = Query(default=None, ge=0),
    overdue_min: int | None = Query(default=None, ge=0),
    overdue_max: int | None = Query(default=None, ge=0),
    awaiting_min: int | None = Query(default=None, ge=0),
    awaiting_max: int | None = Query(default=None, ge=0),
    ontime_min: float | None = Query(default=None, ge=0, le=100),
    ontime_max: float | None = Query(default=None, ge=0, le=100),
    sort_by: DashboardClientSortByLiteral = Query(default="default"),
    sort_dir: SortDirectionLiteral = Query(default="desc"),
    current_user: User = Depends(require_analyst),
    db: Session = Depends(get_db),
) -> PaginatedClientSummariesResponse:
    return list_dashboard_clients(
        db=db,
        current_user=current_user,
        page=page,
        page_size=page_size,
        reference_date=reference_date,
        client_id=client_id,
        client_ids=client_ids,
        squad_id=squad_id,
        squad_ids=squad_ids,
        unassigned_squad_only=unassigned_squad_only,
        assignee_id=assignee_id,
        assignee_ids=assignee_ids,
        delivery_type=delivery_type,
        status=status_filter,
        requested_month=requested_month,
        requested_from=requested_from,
        requested_to=requested_to,
        due_from=due_from,
        due_to=due_to,
        revisions_min=revisions_min,
        revisions_max=revisions_max,
        id_min=id_min,
        id_max=id_max,
        id_search=id_search,
        title_search=title_search,
        has_delivery_url=has_delivery_url,
        quality_flag=quality_flag,
        search=search,
        table_client_ids=table_client_ids,
        table_client_search=table_client_search,
        open_min=open_min,
        open_max=open_max,
        overdue_min=overdue_min,
        overdue_max=overdue_max,
        awaiting_min=awaiting_min,
        awaiting_max=awaiting_max,
        ontime_min=ontime_min,
        ontime_max=ontime_max,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )
