from __future__ import annotations

from datetime import date
import logging
import math
from typing import Any

from sqlalchemy import case, func, or_, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.models.entities import (
    ApprovalStatus,
    Assignee,
    Client,
    Delivery,
    DeliveryEvent,
    DeliveryEventType,
    DeliveryStatus,
    DeliveryType,
    Squad,
    User,
    UserRole,
)
from app.schemas.delivery import (
    ApprovalDecisionRequest,
    AssigneeOption,
    ClientOption,
    DashboardSummaryResponse,
    DeliveryCreateRequest,
    DeliveryDetailResponse,
    DeliveryEventResponse,
    DeliveryItemResponse,
    DeliveryReassignRequest,
    DeliverySubmitRequest,
    DeliveryTypeBreakdownItem,
    DeliveryTypeOption,
    DeliveryUpdateRequest,
    MetadataResponse,
    PaginatedDeliveriesResponse,
    ResubmitPlanningRequest,
    SquadBreakdownItem,
    SquadOption,
    StatusBreakdownItem,
    StatusOption,
)

logger = logging.getLogger(__name__)

TERMINAL_STATUSES = (DeliveryStatus.APPROVED.value, DeliveryStatus.CANCELLED.value)
AWAITING_CLIENT_STATUSES = (
    DeliveryStatus.PENDING_PLANNING.value,
    DeliveryStatus.PENDING_APPROVAL.value,
)
VALID_PLANNING_APPROVED_STATES = (
    ApprovalStatus.APPROVED.value,
    ApprovalStatus.APPROVED_WITH_CAVEATS.value,
    ApprovalStatus.NOT_APPLICABLE.value,
)


class ServiceError(Exception):
    def __init__(
        self,
        status_code: int,
        user_message: str,
        context: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(user_message)
        self.status_code = status_code
        self.user_message = user_message
        self.context = context or {}


def _resolve_scoped_client_id(current_user: User, requested_client_id: int | None = None) -> int | None:
    if current_user.role == UserRole.CLIENT.value:
        if current_user.client_id is None:
            raise ServiceError(
                status_code=403,
                user_message="Sua conta de cliente não possui empresa vinculada.",
                context={"user_id": current_user.id},
            )
        return current_user.client_id
    return requested_client_id


def ensure_delivery_access(delivery: Delivery, current_user: User) -> None:
    if current_user.role == UserRole.CLIENT.value:
        if current_user.client_id is None or delivery.client_id != current_user.client_id:
            raise ServiceError(
                status_code=403,
                user_message="Acesso negado: você só pode acessar ou interagir com entregas do seu próprio cliente.",
                context={
                    "user_id": current_user.id,
                    "user_client_id": current_user.client_id,
                    "delivery_id": delivery.id,
                    "delivery_client_id": delivery.client_id,
                },
            )


def _ensure_analyst_role(current_user: User, action: str) -> None:
    if current_user.role != UserRole.ANALYST.value:
        raise ServiceError(
            status_code=403,
            user_message="Acesso restrito aos analistas da agência.",
            context={"user_id": current_user.id, "role": current_user.role, "action": action},
        )


def _load_delivery_or_404(db: Session, delivery_id: int) -> Delivery:
    stmt = (
        select(Delivery)
        .where(Delivery.id == delivery_id)
        .options(
            selectinload(Delivery.client),
            selectinload(Delivery.squad),
            selectinload(Delivery.assignee),
            selectinload(Delivery.events),
        )
    )
    delivery = db.scalar(stmt)
    if delivery is None:
        raise ServiceError(
            status_code=404,
            user_message="Entrega não encontrada.",
            context={"delivery_id": delivery_id},
        )
    return delivery


def _validate_active_assignee(db: Session, assignee_id: int) -> Assignee:
    assignee = db.scalar(
        select(Assignee).where(Assignee.id == assignee_id).options(selectinload(Assignee.squad))
    )
    if assignee is None:
        raise ServiceError(
            status_code=400,
            user_message="Responsável informado não foi encontrado.",
            context={"assignee_id": assignee_id},
        )
    if not assignee.is_active:
        raise ServiceError(
            status_code=400,
            user_message=f"Não é permitido atribuir entregas a '{assignee.name}', pois o responsável está inativo.",
            context={"assignee_id": assignee_id, "assignee_name": assignee.name},
        )
    return assignee


def _validate_squad(db: Session, squad_id: int) -> Squad:
    squad = db.scalar(select(Squad).where(Squad.id == squad_id))
    if squad is None:
        raise ServiceError(
            status_code=400,
            user_message="Squad informada não foi encontrada.",
            context={"squad_id": squad_id},
        )
    return squad


def _serialize_delivery_item(delivery: Delivery, reference_date: date) -> DeliveryItemResponse:
    is_open = delivery.status not in TERMINAL_STATUSES
    is_currently_overdue = bool(
        is_open and delivery.due_date is not None and delivery.due_date < reference_date
    )
    is_delivered_late = bool(
        delivery.status == DeliveryStatus.APPROVED.value
        and delivery.delivered_date is not None
        and delivery.due_date is not None
        and delivery.delivered_date > delivery.due_date
    )
    days_overdue = (
        (reference_date - delivery.due_date).days
        if is_currently_overdue and delivery.due_date is not None
        else 0
    )
    historical_delay_days = (
        (delivery.delivered_date - delivery.due_date).days
        if is_delivered_late and delivery.delivered_date is not None and delivery.due_date is not None
        else 0
    )
    assignee = delivery.assignee
    needs_reassignment = bool(is_open and (assignee is None or not assignee.is_active))

    return DeliveryItemResponse(
        id=delivery.id,
        legacy_id=delivery.legacy_id,
        client_id=delivery.client_id,
        client_name=delivery.client.name if delivery.client else "",
        squad_id=delivery.squad_id,
        squad_name=delivery.squad.name if delivery.squad else None,
        assignee_id=delivery.assignee_id,
        assignee_name=assignee.name if assignee else None,
        assignee_is_active=assignee.is_active if assignee else None,
        delivery_type=delivery.delivery_type,
        raw_subtype=delivery.raw_subtype,
        title=delivery.title,
        requested_date=delivery.requested_date,
        due_date=delivery.due_date,
        delivered_date=delivery.delivered_date,
        status=delivery.status,
        planning_approval_status=delivery.planning_approval_status,
        final_approval_status=delivery.final_approval_status,
        revision_count=delivery.revision_count,
        delivery_url=delivery.delivery_url,
        delivery_reference=delivery.delivery_reference,
        notes=delivery.notes,
        quality_flags=list(delivery.quality_flags or []),
        is_currently_overdue=is_currently_overdue,
        is_delivered_late=is_delivered_late,
        days_overdue=days_overdue,
        historical_delay_days=historical_delay_days,
        needs_reassignment=needs_reassignment,
        created_at=delivery.created_at,
        updated_at=delivery.updated_at,
    )


def _serialize_delivery_detail(delivery: Delivery, reference_date: date) -> DeliveryDetailResponse:
    item_data = _serialize_delivery_item(delivery, reference_date).model_dump()
    ordered_events = sorted(delivery.events, key=lambda ev: (ev.created_at, ev.id))
    events_payload = [DeliveryEventResponse.model_validate(ev) for ev in ordered_events]
    return DeliveryDetailResponse(**item_data, events=events_payload)


def _commit_and_reload(db: Session, delivery_id: int, action: str) -> Delivery:
    try:
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Database commit failed during '%s' for delivery_id=%s", action, delivery_id, exc_info=exc)
        raise ServiceError(
            status_code=500,
            user_message="Não foi possível salvar a alteração da entrega. Tente novamente.",
            context={"action": action, "delivery_id": delivery_id},
        ) from exc
    db.expire_all()
    return _load_delivery_or_404(db, delivery_id)


def get_metadata(db: Session, current_user: User) -> MetadataResponse:
    scoped_client_id = _resolve_scoped_client_id(current_user)
    if scoped_client_id is not None:
        clients = list(
            db.scalars(select(Client).where(Client.id == scoped_client_id).order_by(Client.name.asc())).all()
        )
    else:
        clients = list(db.scalars(select(Client).order_by(Client.name.asc())).all())

    squads = list(db.scalars(select(Squad).order_by(Squad.name.asc())).all())
    assignees = list(
        db.scalars(
            select(Assignee)
            .options(selectinload(Assignee.squad))
            .order_by(Assignee.is_active.desc(), Assignee.name.asc())
        ).all()
    )

    type_rows = db.execute(
        text(
            "SELECT delivery_type_key, label_pt, requires_planning_approval "
            "FROM dim_delivery_type ORDER BY delivery_type_key ASC"
        )
    ).mappings().all()

    status_rows = db.execute(
        text(
            "SELECT status_key, label_pt, is_terminal, funnel_order "
            "FROM dim_status ORDER BY funnel_order ASC"
        )
    ).mappings().all()

    return MetadataResponse(
        clients=[ClientOption.model_validate(client) for client in clients],
        squads=[SquadOption.model_validate(squad) for squad in squads],
        assignees=[
            AssigneeOption(
                id=assignee.id,
                name=assignee.name,
                squad_id=assignee.squad_id,
                squad_name=assignee.squad.name if assignee.squad else None,
                is_active=assignee.is_active,
            )
            for assignee in assignees
        ],
        delivery_types=[
            DeliveryTypeOption(
                key=str(row["delivery_type_key"]),
                label_pt=str(row["label_pt"]),
                requires_planning_approval=bool(row["requires_planning_approval"]),
            )
            for row in type_rows
        ],
        statuses=[
            StatusOption(
                key=str(row["status_key"]),
                label_pt=str(row["label_pt"]),
                is_terminal=bool(row["is_terminal"]),
                funnel_order=int(row["funnel_order"]),
            )
            for row in status_rows
        ],
        cutoff_reference_date=settings.default_reference_date,
    )


def get_dashboard_summary(
    db: Session,
    current_user: User,
    reference_date: date | None = None,
    client_id: int | None = None,
) -> DashboardSummaryResponse:
    resolved_ref = reference_date or date.today()
    scoped_client_id = _resolve_scoped_client_id(current_user, client_id)
    params = {"ref_date": resolved_ref, "client_id": scoped_client_id}

    kpi_row = db.execute(
        text(
            """
            SELECT
                COUNT(*) AS total_deliveries,
                COUNT(*) FILTER (WHERE NOT ds.is_terminal) AS open_deliveries,
                COUNT(*) FILTER (
                    WHERE NOT ds.is_terminal
                      AND f.due_date_key IS NOT NULL
                      AND f.due_date_key < :ref_date
                ) AS currently_overdue,
                COUNT(*) FILTER (
                    WHERE NOT ds.is_terminal
                      AND (f.due_date_key IS NULL OR f.due_date_key >= :ref_date)
                ) AS on_track_open,
                COUNT(*) FILTER (
                    WHERE f.status_key IN ('pending_planning', 'pending_approval')
                ) AS awaiting_client_action,
                COUNT(*) FILTER (WHERE f.needs_reassignment = TRUE) AS needs_reassignment,
                COUNT(*) FILTER (WHERE f.is_delivered_late = TRUE) AS delivered_late_historical,
                COUNT(*) FILTER (WHERE f.status_key = 'approved') AS approved_total,
                COUNT(*) FILTER (WHERE f.status_key = 'cancelled') AS cancelled_total
            FROM fact_deliveries f
            JOIN dim_status ds ON ds.status_key = f.status_key
            WHERE (CAST(:client_id AS INTEGER) IS NULL OR f.client_key = CAST(:client_id AS INTEGER))
            """
        ),
        params,
    ).mappings().one()

    squad_rows = db.execute(
        text(
            """
            WITH filtered_facts AS (
                SELECT f.*, ds.is_terminal
                FROM fact_deliveries f
                JOIN dim_status ds ON ds.status_key = f.status_key
                WHERE (CAST(:client_id AS INTEGER) IS NULL OR f.client_key = CAST(:client_id AS INTEGER))
            ),
            squad_names AS (
                SELECT name AS squad_name, 0 AS sort_group FROM squads
                UNION
                SELECT COALESCE(squad_name, 'Sem squad') AS squad_name,
                       CASE WHEN squad_name IS NULL THEN 1 ELSE 0 END AS sort_group
                FROM filtered_facts
            )
            SELECT
                sn.squad_name,
                COUNT(ff.delivery_id) AS total_deliveries,
                COUNT(ff.delivery_id) FILTER (WHERE NOT ff.is_terminal) AS open_deliveries,
                COUNT(ff.delivery_id) FILTER (
                    WHERE NOT ff.is_terminal
                      AND ff.due_date_key IS NOT NULL
                      AND ff.due_date_key < :ref_date
                ) AS currently_overdue,
                COUNT(ff.delivery_id) FILTER (WHERE ff.is_delivered_late = TRUE) AS delivered_late_historical,
                COUNT(ff.delivery_id) FILTER (WHERE ff.needs_reassignment = TRUE) AS needs_reassignment
            FROM (
                SELECT squad_name, MIN(sort_group) AS sort_group
                FROM squad_names
                GROUP BY squad_name
            ) sn
            LEFT JOIN filtered_facts ff ON COALESCE(ff.squad_name, 'Sem squad') = sn.squad_name
            GROUP BY sn.squad_name, sn.sort_group
            ORDER BY sn.sort_group ASC, sn.squad_name ASC
            """
        ),
        params,
    ).mappings().all()

    type_rows = db.execute(
        text(
            """
            SELECT
                dt.delivery_type_key AS delivery_type,
                dt.label_pt,
                COUNT(f.delivery_id) AS total_deliveries,
                COUNT(f.delivery_id) FILTER (WHERE NOT ds.is_terminal) AS open_deliveries,
                COUNT(f.delivery_id) FILTER (
                    WHERE NOT ds.is_terminal
                      AND f.due_date_key IS NOT NULL
                      AND f.due_date_key < :ref_date
                ) AS currently_overdue,
                COUNT(f.delivery_id) FILTER (WHERE f.is_delivered_late = TRUE) AS delivered_late_historical
            FROM dim_delivery_type dt
            LEFT JOIN fact_deliveries f
                ON f.delivery_type_key = dt.delivery_type_key
                AND (CAST(:client_id AS INTEGER) IS NULL OR f.client_key = CAST(:client_id AS INTEGER))
            LEFT JOIN dim_status ds ON ds.status_key = f.status_key
            GROUP BY dt.delivery_type_key, dt.label_pt
            ORDER BY dt.delivery_type_key ASC
            """
        ),
        params,
    ).mappings().all()

    status_rows = db.execute(
        text(
            """
            SELECT
                ds.status_key AS status,
                ds.label_pt,
                ds.is_terminal,
                ds.funnel_order,
                COUNT(f.delivery_id) AS count
            FROM dim_status ds
            LEFT JOIN fact_deliveries f
                ON f.status_key = ds.status_key
                AND (CAST(:client_id AS INTEGER) IS NULL OR f.client_key = CAST(:client_id AS INTEGER))
            GROUP BY ds.status_key, ds.label_pt, ds.is_terminal, ds.funnel_order
            ORDER BY ds.funnel_order ASC
            """
        ),
        params,
    ).mappings().all()

    return DashboardSummaryResponse(
        reference_date=resolved_ref,
        scoped_client_id=scoped_client_id,
        total_deliveries=int(kpi_row["total_deliveries"]),
        open_deliveries=int(kpi_row["open_deliveries"]),
        currently_overdue=int(kpi_row["currently_overdue"]),
        on_track_open=int(kpi_row["on_track_open"]),
        awaiting_client_action=int(kpi_row["awaiting_client_action"]),
        needs_reassignment=int(kpi_row["needs_reassignment"]),
        delivered_late_historical=int(kpi_row["delivered_late_historical"]),
        approved_total=int(kpi_row["approved_total"]),
        cancelled_total=int(kpi_row["cancelled_total"]),
        by_squad=[
            SquadBreakdownItem(
                squad_name=str(row["squad_name"]),
                total_deliveries=int(row["total_deliveries"]),
                open_deliveries=int(row["open_deliveries"]),
                currently_overdue=int(row["currently_overdue"]),
                delivered_late_historical=int(row["delivered_late_historical"]),
                needs_reassignment=int(row["needs_reassignment"]),
            )
            for row in squad_rows
        ],
        by_delivery_type=[
            DeliveryTypeBreakdownItem(
                delivery_type=str(row["delivery_type"]),
                label_pt=str(row["label_pt"]),
                total_deliveries=int(row["total_deliveries"]),
                open_deliveries=int(row["open_deliveries"]),
                currently_overdue=int(row["currently_overdue"]),
                delivered_late_historical=int(row["delivered_late_historical"]),
            )
            for row in type_rows
        ],
        by_status=[
            StatusBreakdownItem(
                status=str(row["status"]),
                label_pt=str(row["label_pt"]),
                is_terminal=bool(row["is_terminal"]),
                funnel_order=int(row["funnel_order"]),
                count=int(row["count"]),
            )
            for row in status_rows
        ],
    )


def list_deliveries(
    db: Session,
    current_user: User,
    *,
    page: int = 1,
    page_size: int = 25,
    search: str | None = None,
    client_id: int | None = None,
    squad_id: int | None = None,
    assignee_id: int | None = None,
    delivery_type: str | None = None,
    status: str | None = None,
    overdue_only: bool = False,
    delivered_late_only: bool = False,
    awaiting_client_only: bool = False,
    needs_reassignment_only: bool = False,
    reference_date: date | None = None,
) -> PaginatedDeliveriesResponse:
    resolved_ref = reference_date or date.today()
    scoped_client_id = _resolve_scoped_client_id(current_user, client_id)

    stmt = (
        select(Delivery)
        .join(Delivery.client)
        .outerjoin(Delivery.assignee)
        .options(
            selectinload(Delivery.client),
            selectinload(Delivery.squad),
            selectinload(Delivery.assignee),
        )
    )

    if scoped_client_id is not None:
        stmt = stmt.where(Delivery.client_id == scoped_client_id)
    if squad_id is not None:
        stmt = stmt.where(Delivery.squad_id == squad_id)
    if assignee_id is not None:
        stmt = stmt.where(Delivery.assignee_id == assignee_id)
    if delivery_type is not None and delivery_type.strip():
        stmt = stmt.where(Delivery.delivery_type == delivery_type.strip())
    if status is not None and status.strip():
        stmt = stmt.where(Delivery.status == status.strip())

    if overdue_only:
        stmt = stmt.where(
            Delivery.status.notin_(TERMINAL_STATUSES),
            Delivery.due_date.is_not(None),
            Delivery.due_date < resolved_ref,
        )
    if delivered_late_only:
        stmt = stmt.where(
            Delivery.status == DeliveryStatus.APPROVED.value,
            Delivery.delivered_date.is_not(None),
            Delivery.due_date.is_not(None),
            Delivery.delivered_date > Delivery.due_date,
        )
    if awaiting_client_only:
        stmt = stmt.where(Delivery.status.in_(AWAITING_CLIENT_STATUSES))
    if needs_reassignment_only:
        stmt = stmt.where(
            Delivery.status.notin_(TERMINAL_STATUSES),
            or_(Delivery.assignee_id.is_(None), Assignee.is_active.is_(False)),
        )

    if search is not None and search.strip():
        cleaned_search = search.strip()
        like_pattern = f"%{cleaned_search}%"
        search_clauses = [
            Delivery.title.ilike(like_pattern),
            Client.name.ilike(like_pattern),
            Delivery.notes.ilike(like_pattern),
            Delivery.raw_subtype.ilike(like_pattern),
        ]
        numeric_candidate = cleaned_search.lstrip("#").strip()
        if numeric_candidate.isdigit():
            numeric_id = int(numeric_candidate)
            search_clauses.append(Delivery.legacy_id == numeric_id)
            search_clauses.append(Delivery.id == numeric_id)
        stmt = stmt.where(or_(*search_clauses))

    total = int(db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 0

    ordered_stmt = stmt.order_by(
        case((Delivery.status.in_(TERMINAL_STATUSES), 1), else_=0).asc(),
        Delivery.due_date.asc().nulls_last(),
        Delivery.id.desc(),
    ).offset((page - 1) * page_size).limit(page_size)

    deliveries = list(db.scalars(ordered_stmt).all())
    items = [_serialize_delivery_item(d, resolved_ref) for d in deliveries]

    return PaginatedDeliveriesResponse(
        page=page,
        page_size=page_size,
        total=total,
        total_pages=total_pages,
        reference_date=resolved_ref,
        items=items,
    )


def get_delivery_detail(
    db: Session,
    delivery_id: int,
    current_user: User,
    reference_date: date | None = None,
) -> DeliveryDetailResponse:
    resolved_ref = reference_date or date.today()
    delivery = _load_delivery_or_404(db, delivery_id)
    ensure_delivery_access(delivery, current_user)
    return _serialize_delivery_detail(delivery, resolved_ref)


def create_delivery(
    db: Session,
    payload: DeliveryCreateRequest,
    current_user: User,
    reference_date: date | None = None,
) -> DeliveryDetailResponse:
    _ensure_analyst_role(current_user, action="create_delivery")
    resolved_ref = reference_date or date.today()

    client = db.scalar(select(Client).where(Client.id == payload.client_id))
    if client is None:
        raise ServiceError(
            status_code=400,
            user_message="Cliente informado não foi encontrado.",
            context={"client_id": payload.client_id},
        )

    assignee = (
        _validate_active_assignee(db, payload.assignee_id)
        if payload.assignee_id is not None
        else None
    )
    resolved_squad_id = payload.squad_id
    if resolved_squad_id is not None:
        _validate_squad(db, resolved_squad_id)
    elif assignee is not None and assignee.squad_id is not None:
        resolved_squad_id = assignee.squad_id

    if payload.delivery_type == DeliveryType.REPORT.value:
        planning_status = ApprovalStatus.NOT_APPLICABLE.value
        initial_status = DeliveryStatus.IN_PRODUCTION.value
        initial_comment = "Entrega cadastrada (relatório sem etapa de planejamento — encaminhada para produção)."
    else:
        planning_status = ApprovalStatus.PENDING.value
        initial_status = DeliveryStatus.PENDING_PLANNING.value
        initial_comment = "Entrega cadastrada aguardando aprovação de planejamento pelo cliente."

    delivery = Delivery(
        client_id=client.id,
        squad_id=resolved_squad_id,
        assignee_id=assignee.id if assignee else None,
        delivery_type=payload.delivery_type,
        raw_subtype=payload.raw_subtype,
        title=payload.title,
        requested_date=payload.requested_date,
        due_date=payload.due_date,
        delivered_date=None,
        status=initial_status,
        planning_approval_status=planning_status,
        final_approval_status=ApprovalStatus.PENDING.value,
        revision_count=0,
        delivery_url=payload.delivery_url,
        delivery_reference=None,
        notes=payload.notes,
        quality_flags=[],
    )
    db.add(delivery)
    db.flush()

    db.add(
        DeliveryEvent(
            delivery_id=delivery.id,
            actor_user_id=current_user.id,
            actor_label=current_user.full_name,
            event_type=DeliveryEventType.CREATED.value,
            from_status=None,
            to_status=initial_status,
            comment=initial_comment,
        )
    )

    reloaded = _commit_and_reload(db, delivery.id, action="create_delivery")
    return _serialize_delivery_detail(reloaded, resolved_ref)


def update_delivery(
    db: Session,
    delivery_id: int,
    payload: DeliveryUpdateRequest,
    current_user: User,
    reference_date: date | None = None,
) -> DeliveryDetailResponse:
    _ensure_analyst_role(current_user, action="update_delivery")
    resolved_ref = reference_date or date.today()
    delivery = _load_delivery_or_404(db, delivery_id)
    fields_set = payload.model_fields_set

    new_assignee: Assignee | None = None
    if "assignee_id" in fields_set and payload.assignee_id is not None:
        new_assignee = _validate_active_assignee(db, payload.assignee_id)

    if "squad_id" in fields_set and payload.squad_id is not None:
        _validate_squad(db, payload.squad_id)

    if "due_date" in fields_set and payload.due_date is not None:
        if payload.due_date < delivery.requested_date:
            raise ServiceError(
                status_code=400,
                user_message="A data prevista não pode ser anterior à data de solicitação.",
                context={
                    "delivery_id": delivery.id,
                    "requested_date": str(delivery.requested_date),
                    "due_date": str(payload.due_date),
                },
            )

    if "status" in fields_set and payload.status is not None and payload.status != delivery.status:
        target_status = payload.status
        if (
            delivery.delivery_type in (DeliveryType.CONTENT.value, DeliveryType.ANALYSIS.value)
            and delivery.planning_approval_status not in VALID_PLANNING_APPROVED_STATES
            and target_status
            in (
                DeliveryStatus.IN_PRODUCTION.value,
                DeliveryStatus.PENDING_APPROVAL.value,
                DeliveryStatus.APPROVED.value,
            )
        ):
            raise ServiceError(
                status_code=400,
                user_message="O planejamento precisa ser aprovado pelo cliente antes de avançar para produção ou entrega.",
                context={"delivery_id": delivery.id, "target_status": target_status},
            )

    events_to_add: list[DeliveryEvent] = []
    updated_flags = list(delivery.quality_flags or [])

    if "title" in fields_set and payload.title is not None:
        delivery.title = payload.title

    if "notes" in fields_set:
        delivery.notes = payload.notes

    if "delivery_url" in fields_set:
        delivery.delivery_url = payload.delivery_url

    if "squad_id" in fields_set:
        delivery.squad_id = payload.squad_id

    if "assignee_id" in fields_set and payload.assignee_id != delivery.assignee_id:
        old_name = delivery.assignee.name if delivery.assignee else "Sem responsável"
        if new_assignee is not None:
            delivery.assignee_id = new_assignee.id
            if "squad_id" not in fields_set and new_assignee.squad_id is not None:
                delivery.squad_id = new_assignee.squad_id
            if "inactive_assignee_open" in updated_flags:
                updated_flags = [flag for flag in updated_flags if flag != "inactive_assignee_open"]
            new_name = new_assignee.name
        else:
            delivery.assignee_id = None
            new_name = "Sem responsável"

        events_to_add.append(
            DeliveryEvent(
                delivery_id=delivery.id,
                actor_user_id=current_user.id,
                actor_label=current_user.full_name,
                event_type=DeliveryEventType.REASSIGNED.value,
                from_status=delivery.status,
                to_status=delivery.status,
                comment=payload.comment or f"Responsável alterado de '{old_name}' para '{new_name}'.",
            )
        )

    if "due_date" in fields_set and payload.due_date != delivery.due_date:
        old_due = delivery.due_date.isoformat() if delivery.due_date else "sem prazo"
        new_due = payload.due_date.isoformat() if payload.due_date else "sem prazo"
        delivery.due_date = payload.due_date
        if payload.due_date is not None and "missing_due_date" in updated_flags:
            updated_flags = [flag for flag in updated_flags if flag != "missing_due_date"]
        events_to_add.append(
            DeliveryEvent(
                delivery_id=delivery.id,
                actor_user_id=current_user.id,
                actor_label=current_user.full_name,
                event_type=DeliveryEventType.DUE_DATE_UPDATED.value,
                from_status=delivery.status,
                to_status=delivery.status,
                comment=payload.comment or f"Prazo previsto atualizado de {old_due} para {new_due}.",
            )
        )

    if "status" in fields_set and payload.status is not None and payload.status != delivery.status:
        previous_status = delivery.status
        target_status = payload.status
        delivery.status = target_status
        if target_status == DeliveryStatus.PENDING_PLANNING.value:
            delivery.planning_approval_status = ApprovalStatus.PENDING.value

        event_type = (
            DeliveryEventType.CANCELLED.value
            if target_status == DeliveryStatus.CANCELLED.value
            else DeliveryEventType.STATUS_CHANGED.value
        )
        events_to_add.append(
            DeliveryEvent(
                delivery_id=delivery.id,
                actor_user_id=current_user.id,
                actor_label=current_user.full_name,
                event_type=event_type,
                from_status=previous_status,
                to_status=target_status,
                comment=payload.comment or f"Status alterado de '{previous_status}' para '{target_status}'.",
            )
        )

    delivery.quality_flags = updated_flags
    if events_to_add:
        db.add_all(events_to_add)

    reloaded = _commit_and_reload(db, delivery.id, action="update_delivery")
    return _serialize_delivery_detail(reloaded, resolved_ref)


def reassign_delivery(
    db: Session,
    delivery_id: int,
    payload: DeliveryReassignRequest,
    current_user: User,
    reference_date: date | None = None,
) -> DeliveryDetailResponse:
    _ensure_analyst_role(current_user, action="reassign_delivery")
    resolved_ref = reference_date or date.today()
    delivery = _load_delivery_or_404(db, delivery_id)

    assignee = _validate_active_assignee(db, payload.assignee_id)
    if payload.squad_id is not None:
        _validate_squad(db, payload.squad_id)
        target_squad_id = payload.squad_id
    elif assignee.squad_id is not None:
        target_squad_id = assignee.squad_id
    else:
        target_squad_id = delivery.squad_id

    old_name = delivery.assignee.name if delivery.assignee else "Sem responsável"
    delivery.assignee_id = assignee.id
    delivery.squad_id = target_squad_id
    delivery.quality_flags = [
        flag for flag in (delivery.quality_flags or []) if flag != "inactive_assignee_open"
    ]

    db.add(
        DeliveryEvent(
            delivery_id=delivery.id,
            actor_user_id=current_user.id,
            actor_label=current_user.full_name,
            event_type=DeliveryEventType.REASSIGNED.value,
            from_status=delivery.status,
            to_status=delivery.status,
            comment=payload.comment or f"Entrega redistribuída de '{old_name}' para '{assignee.name}'.",
        )
    )

    reloaded = _commit_and_reload(db, delivery.id, action="reassign_delivery")
    return _serialize_delivery_detail(reloaded, resolved_ref)


def submit_delivery_for_approval(
    db: Session,
    delivery_id: int,
    payload: DeliverySubmitRequest,
    current_user: User,
    reference_date: date | None = None,
) -> DeliveryDetailResponse:
    _ensure_analyst_role(current_user, action="submit_delivery")
    resolved_ref = reference_date or date.today()
    delivery = _load_delivery_or_404(db, delivery_id)

    if delivery.status in TERMINAL_STATUSES:
        raise ServiceError(
            status_code=400,
            user_message="Não é possível enviar para aprovação uma entrega já finalizada ou cancelada.",
            context={"delivery_id": delivery.id, "status": delivery.status},
        )

    if (
        delivery.delivery_type in (DeliveryType.CONTENT.value, DeliveryType.ANALYSIS.value)
        and delivery.planning_approval_status not in VALID_PLANNING_APPROVED_STATES
    ):
        raise ServiceError(
            status_code=400,
            user_message="A entrega só pode ser enviada para aprovação final após a aprovação do planejamento pelo cliente.",
            context={
                "delivery_id": delivery.id,
                "delivery_type": delivery.delivery_type,
                "planning_approval_status": delivery.planning_approval_status,
            },
        )

    resolved_delivered_date = payload.delivered_date or date.today()
    if resolved_delivered_date < delivery.requested_date:
        raise ServiceError(
            status_code=400,
            user_message="A data de entrega não pode ser anterior à data de solicitação.",
            context={
                "delivery_id": delivery.id,
                "requested_date": str(delivery.requested_date),
                "delivered_date": str(resolved_delivered_date),
            },
        )

    previous_status = delivery.status
    delivery.delivery_url = payload.delivery_url
    delivery.delivered_date = resolved_delivered_date
    delivery.status = DeliveryStatus.PENDING_APPROVAL.value
    delivery.final_approval_status = ApprovalStatus.PENDING.value

    db.add(
        DeliveryEvent(
            delivery_id=delivery.id,
            actor_user_id=current_user.id,
            actor_label=current_user.full_name,
            event_type=DeliveryEventType.SUBMITTED_FOR_APPROVAL.value,
            from_status=previous_status,
            to_status=DeliveryStatus.PENDING_APPROVAL.value,
            comment=payload.comment or f"Entregável enviado para aprovação final ({payload.delivery_url}).",
        )
    )

    reloaded = _commit_and_reload(db, delivery.id, action="submit_delivery")
    return _serialize_delivery_detail(reloaded, resolved_ref)


def resubmit_planning(
    db: Session,
    delivery_id: int,
    payload: ResubmitPlanningRequest,
    current_user: User,
    reference_date: date | None = None,
) -> DeliveryDetailResponse:
    _ensure_analyst_role(current_user, action="resubmit_planning")
    resolved_ref = reference_date or date.today()
    delivery = _load_delivery_or_404(db, delivery_id)

    if delivery.planning_approval_status == ApprovalStatus.NOT_APPLICABLE.value:
        raise ServiceError(
            status_code=400,
            user_message="Entregas do tipo Relatório não possuem etapa de planejamento.",
            context={"delivery_id": delivery.id},
        )

    if delivery.status != DeliveryStatus.CHANGES_REQUESTED.value or (
        delivery.planning_approval_status != ApprovalStatus.REJECTED.value
    ):
        raise ServiceError(
            status_code=400,
            user_message="O reenvio de planejamento só é permitido quando o planejamento está pendente de ajuste.",
            context={
                "delivery_id": delivery.id,
                "status": delivery.status,
                "planning_approval_status": delivery.planning_approval_status,
            },
        )

    if payload.due_date is not None:
        if payload.due_date < delivery.requested_date:
            raise ServiceError(
                status_code=400,
                user_message="A data prevista não pode ser anterior à data de solicitação.",
                context={"delivery_id": delivery.id},
            )
        delivery.due_date = payload.due_date

    previous_status = delivery.status
    delivery.planning_approval_status = ApprovalStatus.PENDING.value
    delivery.status = DeliveryStatus.PENDING_PLANNING.value

    db.add(
        DeliveryEvent(
            delivery_id=delivery.id,
            actor_user_id=current_user.id,
            actor_label=current_user.full_name,
            event_type=DeliveryEventType.STATUS_CHANGED.value,
            from_status=previous_status,
            to_status=DeliveryStatus.PENDING_PLANNING.value,
            comment=payload.comment or "Planejamento revisado e reenviado para aprovação do cliente.",
        )
    )

    reloaded = _commit_and_reload(db, delivery.id, action="resubmit_planning")
    return _serialize_delivery_detail(reloaded, resolved_ref)


def _validate_decision_comment(payload: ApprovalDecisionRequest) -> str | None:
    if payload.decision in ("approve_with_caveats", "request_changes") and not payload.comment:
        raise ServiceError(
            status_code=400,
            user_message="É obrigatório informar um comentário ao aprovar com ressalvas ou solicitar ajustes.",
            context={"decision": payload.decision},
        )
    return payload.comment


def decide_planning(
    db: Session,
    delivery_id: int,
    payload: ApprovalDecisionRequest,
    current_user: User,
    reference_date: date | None = None,
) -> DeliveryDetailResponse:
    resolved_ref = reference_date or date.today()
    delivery = _load_delivery_or_404(db, delivery_id)
    ensure_delivery_access(delivery, current_user)
    comment = _validate_decision_comment(payload)

    if delivery.planning_approval_status == ApprovalStatus.NOT_APPLICABLE.value:
        raise ServiceError(
            status_code=400,
            user_message="Esta entrega não possui etapa de aprovação de planejamento.",
            context={"delivery_id": delivery.id, "delivery_type": delivery.delivery_type},
        )

    valid_for_planning = delivery.status == DeliveryStatus.PENDING_PLANNING.value or (
        delivery.status == DeliveryStatus.CHANGES_REQUESTED.value
        and delivery.planning_approval_status == ApprovalStatus.REJECTED.value
    )
    if not valid_for_planning:
        raise ServiceError(
            status_code=400,
            user_message="Esta entrega não está aguardando decisão de planejamento.",
            context={
                "delivery_id": delivery.id,
                "status": delivery.status,
                "planning_approval_status": delivery.planning_approval_status,
            },
        )

    previous_status = delivery.status
    if payload.decision == "approve":
        delivery.planning_approval_status = ApprovalStatus.APPROVED.value
        delivery.status = DeliveryStatus.IN_PRODUCTION.value
        event_type = DeliveryEventType.PLANNING_APPROVED.value
        event_comment = comment or "Planejamento aprovado pelo cliente."
    elif payload.decision == "approve_with_caveats":
        delivery.planning_approval_status = ApprovalStatus.APPROVED_WITH_CAVEATS.value
        delivery.status = DeliveryStatus.IN_PRODUCTION.value
        event_type = DeliveryEventType.PLANNING_APPROVED.value
        event_comment = comment
    else:
        delivery.planning_approval_status = ApprovalStatus.REJECTED.value
        delivery.status = DeliveryStatus.CHANGES_REQUESTED.value
        delivery.revision_count = (delivery.revision_count or 0) + 1
        event_type = DeliveryEventType.PLANNING_CHANGES_REQUESTED.value
        event_comment = comment

    db.add(
        DeliveryEvent(
            delivery_id=delivery.id,
            actor_user_id=current_user.id,
            actor_label=current_user.full_name,
            event_type=event_type,
            from_status=previous_status,
            to_status=delivery.status,
            comment=event_comment,
        )
    )

    reloaded = _commit_and_reload(db, delivery.id, action="decide_planning")
    return _serialize_delivery_detail(reloaded, resolved_ref)


def decide_final(
    db: Session,
    delivery_id: int,
    payload: ApprovalDecisionRequest,
    current_user: User,
    reference_date: date | None = None,
) -> DeliveryDetailResponse:
    resolved_ref = reference_date or date.today()
    delivery = _load_delivery_or_404(db, delivery_id)
    ensure_delivery_access(delivery, current_user)
    comment = _validate_decision_comment(payload)

    if delivery.status != DeliveryStatus.PENDING_APPROVAL.value:
        raise ServiceError(
            status_code=400,
            user_message="Esta entrega não está aguardando aprovação final.",
            context={"delivery_id": delivery.id, "status": delivery.status},
        )

    previous_status = delivery.status
    if payload.decision == "approve":
        delivery.final_approval_status = ApprovalStatus.APPROVED.value
        delivery.status = DeliveryStatus.APPROVED.value
        if delivery.delivered_date is None:
            delivery.delivered_date = date.today()
        event_type = DeliveryEventType.FINAL_APPROVED.value
        event_comment = comment or "Entrega final aprovada pelo cliente."
    elif payload.decision == "approve_with_caveats":
        delivery.final_approval_status = ApprovalStatus.APPROVED_WITH_CAVEATS.value
        delivery.status = DeliveryStatus.APPROVED.value
        if delivery.delivered_date is None:
            delivery.delivered_date = date.today()
        event_type = DeliveryEventType.FINAL_APPROVED.value
        event_comment = comment
    else:
        delivery.final_approval_status = ApprovalStatus.REJECTED.value
        delivery.status = DeliveryStatus.CHANGES_REQUESTED.value
        delivery.revision_count = (delivery.revision_count or 0) + 1
        event_type = DeliveryEventType.FINAL_CHANGES_REQUESTED.value
        event_comment = comment

    db.add(
        DeliveryEvent(
            delivery_id=delivery.id,
            actor_user_id=current_user.id,
            actor_label=current_user.full_name,
            event_type=event_type,
            from_status=previous_status,
            to_status=delivery.status,
            comment=event_comment,
        )
    )

    reloaded = _commit_and_reload(db, delivery.id, action="decide_final")
    return _serialize_delivery_detail(reloaded, resolved_ref)
