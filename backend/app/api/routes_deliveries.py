from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Path, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_analyst
from app.core.database import get_db
from app.models.entities import User
from app.schemas.delivery import (
    ApprovalDecisionRequest,
    BulkReassignRequest,
    BulkReassignResponse,
    ChangesScopeLiteral,
    DeliveryCreateRequest,
    DeliveryDetailResponse,
    DeliveryLifecycleActionRequest,
    DeliveryReassignRequest,
    DeliverySortByLiteral,
    DeliverySubmitRequest,
    DeliveryUpdateRequest,
    PaginatedDeliveriesResponse,
    ResubmitPlanningRequest,
    SortDirectionLiteral,
)
from app.services.delivery_service import (
    bulk_reassign_deliveries,
    cancel_delivery,
    create_delivery,
    decide_final,
    decide_planning,
    get_delivery_detail,
    list_deliveries,
    reassign_delivery,
    reopen_delivery,
    resubmit_planning,
    submit_delivery_for_approval,
    update_delivery,
)

router = APIRouter(prefix="/api/deliveries", tags=["deliveries"])


@router.get("", response_model=PaginatedDeliveriesResponse)
def read_deliveries(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=200),
    search: str | None = Query(default=None),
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
    overdue_only: bool = Query(default=False),
    on_track_only: bool = Query(default=False),
    delivered_late_only: bool = Query(default=False),
    delivered_on_time_only: bool = Query(default=False),
    awaiting_client_only: bool = Query(default=False),
    needs_reassignment_only: bool = Query(default=False),
    has_active_assignee_only: bool = Query(default=False),
    changes_scope: ChangesScopeLiteral | None = Query(default=None),
    has_quality_flags: bool = Query(default=False),
    quality_flag: str | None = Query(default=None),
    open_only: bool = Query(default=False),
    sort_by: DeliverySortByLiteral = Query(default="priority"),
    sort_dir: SortDirectionLiteral = Query(default="asc"),
    reference_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PaginatedDeliveriesResponse:
    return list_deliveries(
        db=db,
        current_user=current_user,
        page=page,
        page_size=page_size,
        search=search,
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
        overdue_only=overdue_only,
        on_track_only=on_track_only,
        delivered_late_only=delivered_late_only,
        delivered_on_time_only=delivered_on_time_only,
        awaiting_client_only=awaiting_client_only,
        needs_reassignment_only=needs_reassignment_only,
        has_active_assignee_only=has_active_assignee_only,
        changes_scope=changes_scope,
        has_quality_flags=has_quality_flags,
        quality_flag=quality_flag,
        open_only=open_only,
        sort_by=sort_by,
        sort_dir=sort_dir,
        reference_date=reference_date,
    )


@router.post("/bulk-reassign", response_model=BulkReassignResponse)
def post_bulk_reassign(
    payload: BulkReassignRequest,
    current_user: User = Depends(require_analyst),
    db: Session = Depends(get_db),
) -> BulkReassignResponse:
    return bulk_reassign_deliveries(
        db=db,
        payload=payload,
        current_user=current_user,
    )


@router.post("", response_model=DeliveryDetailResponse, status_code=status.HTTP_201_CREATED)
def post_delivery(
    payload: DeliveryCreateRequest,
    reference_date: date | None = Query(default=None),
    current_user: User = Depends(require_analyst),
    db: Session = Depends(get_db),
) -> DeliveryDetailResponse:
    return create_delivery(
        db=db,
        payload=payload,
        current_user=current_user,
        reference_date=reference_date,
    )


@router.get("/{delivery_id}", response_model=DeliveryDetailResponse)
def read_delivery_by_id(
    delivery_id: int = Path(..., gt=0),
    reference_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DeliveryDetailResponse:
    return get_delivery_detail(
        db=db,
        delivery_id=delivery_id,
        current_user=current_user,
        reference_date=reference_date,
    )


@router.patch("/{delivery_id}", response_model=DeliveryDetailResponse)
def patch_delivery(
    payload: DeliveryUpdateRequest,
    delivery_id: int = Path(..., gt=0),
    reference_date: date | None = Query(default=None),
    current_user: User = Depends(require_analyst),
    db: Session = Depends(get_db),
) -> DeliveryDetailResponse:
    return update_delivery(
        db=db,
        delivery_id=delivery_id,
        payload=payload,
        current_user=current_user,
        reference_date=reference_date,
    )


@router.post("/{delivery_id}/reassign", response_model=DeliveryDetailResponse)
def post_reassign_delivery(
    payload: DeliveryReassignRequest,
    delivery_id: int = Path(..., gt=0),
    reference_date: date | None = Query(default=None),
    current_user: User = Depends(require_analyst),
    db: Session = Depends(get_db),
) -> DeliveryDetailResponse:
    return reassign_delivery(
        db=db,
        delivery_id=delivery_id,
        payload=payload,
        current_user=current_user,
        reference_date=reference_date,
    )


@router.post("/{delivery_id}/submit", response_model=DeliveryDetailResponse)
def post_submit_delivery(
    payload: DeliverySubmitRequest,
    delivery_id: int = Path(..., gt=0),
    reference_date: date | None = Query(default=None),
    current_user: User = Depends(require_analyst),
    db: Session = Depends(get_db),
) -> DeliveryDetailResponse:
    return submit_delivery_for_approval(
        db=db,
        delivery_id=delivery_id,
        payload=payload,
        current_user=current_user,
        reference_date=reference_date,
    )


@router.post("/{delivery_id}/resubmit-planning", response_model=DeliveryDetailResponse)
def post_resubmit_planning(
    payload: ResubmitPlanningRequest,
    delivery_id: int = Path(..., gt=0),
    reference_date: date | None = Query(default=None),
    current_user: User = Depends(require_analyst),
    db: Session = Depends(get_db),
) -> DeliveryDetailResponse:
    return resubmit_planning(
        db=db,
        delivery_id=delivery_id,
        payload=payload,
        current_user=current_user,
        reference_date=reference_date,
    )


@router.post("/{delivery_id}/planning-decision", response_model=DeliveryDetailResponse)
def post_planning_decision(
    payload: ApprovalDecisionRequest,
    delivery_id: int = Path(..., gt=0),
    reference_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DeliveryDetailResponse:
    return decide_planning(
        db=db,
        delivery_id=delivery_id,
        payload=payload,
        current_user=current_user,
        reference_date=reference_date,
    )


@router.post("/{delivery_id}/final-decision", response_model=DeliveryDetailResponse)
def post_final_decision(
    payload: ApprovalDecisionRequest,
    delivery_id: int = Path(..., gt=0),
    reference_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DeliveryDetailResponse:
    return decide_final(
        db=db,
        delivery_id=delivery_id,
        payload=payload,
        current_user=current_user,
        reference_date=reference_date,
    )


@router.post("/{delivery_id}/cancel", response_model=DeliveryDetailResponse)
def post_cancel_delivery(
    payload: DeliveryLifecycleActionRequest,
    delivery_id: int = Path(..., gt=0),
    reference_date: date | None = Query(default=None),
    current_user: User = Depends(require_analyst),
    db: Session = Depends(get_db),
) -> DeliveryDetailResponse:
    return cancel_delivery(
        db=db,
        delivery_id=delivery_id,
        payload=payload,
        current_user=current_user,
        reference_date=reference_date,
    )


@router.post("/{delivery_id}/reopen", response_model=DeliveryDetailResponse)
def post_reopen_delivery(
    payload: DeliveryLifecycleActionRequest,
    delivery_id: int = Path(..., gt=0),
    reference_date: date | None = Query(default=None),
    current_user: User = Depends(require_analyst),
    db: Session = Depends(get_db),
) -> DeliveryDetailResponse:
    return reopen_delivery(
        db=db,
        delivery_id=delivery_id,
        payload=payload,
        current_user=current_user,
        reference_date=reference_date,
    )
