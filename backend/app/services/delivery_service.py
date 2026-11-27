from __future__ import annotations

from datetime import date
import logging
import math
import re
from typing import Any

from sqlalchemy import String, cast, case, func, or_, select, text
from sqlalchemy.dialects.postgresql import JSONB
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
    ImportBatch,
    Squad,
    User,
    UserRole,
)
from app.schemas.delivery import (
    ApprovalDecisionRequest,
    AssigneeOption,
    BulkReassignRequest,
    BulkReassignResponse,
    ClientOption,
    ClientSummaryItem,
    DashboardSummaryResponse,
    DeliveryCreateRequest,
    DeliveryDetailResponse,
    DeliveryEventResponse,
    DeliveryItemResponse,
    DeliveryLifecycleActionRequest,
    DeliveryReassignRequest,
    DeliverySubmitRequest,
    DeliveryTypeBreakdownItem,
    DeliveryTypeOption,
    DeliveryUpdateRequest,
    ImportBatchSummary,
    MetadataResponse,
    MonthlyTrendItem,
    PaginatedClientSummariesResponse,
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


def _serialize_delivery_item(
    delivery: Delivery,
    reference_date: date,
    *,
    include_internal: bool = True,
) -> DeliveryItemResponse:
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
        squad_id=delivery.squad_id if include_internal else delivery.squad_id,
        squad_name=delivery.squad.name if delivery.squad else None,
        assignee_id=delivery.assignee_id if include_internal else None,
        assignee_name=assignee.name if (assignee and include_internal) else None,
        assignee_is_active=assignee.is_active if (assignee and include_internal) else None,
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
        notes=delivery.notes if include_internal else None,
        quality_flags=list(delivery.quality_flags or []) if include_internal else [],
        is_currently_overdue=is_currently_overdue,
        is_delivered_late=is_delivered_late,
        days_overdue=days_overdue,
        historical_delay_days=historical_delay_days,
        needs_reassignment=needs_reassignment if include_internal else False,
        created_at=delivery.created_at,
        updated_at=delivery.updated_at,
    )


def _serialize_event_for_viewer(
    ev: DeliveryEvent,
    *,
    include_internal: bool,
) -> DeliveryEventResponse:
    if include_internal:
        return DeliveryEventResponse.model_validate(ev)

    if ev.event_type == DeliveryEventType.IMPORTED.value:
        return DeliveryEventResponse(
            id=ev.id,
            delivery_id=ev.delivery_id,
            actor_user_id=None,
            actor_label="Equipe Conversion",
            event_type=ev.event_type,
            from_status=ev.from_status,
            to_status=ev.to_status,
            comment=None,
            created_at=ev.created_at,
        )

    if ev.actor_label == "Histórico da Planilha":
        return DeliveryEventResponse(
            id=ev.id,
            delivery_id=ev.delivery_id,
            actor_user_id=None,
            actor_label="Equipe Conversion",
            event_type=ev.event_type,
            from_status=ev.from_status,
            to_status=ev.to_status,
            comment=None,
            created_at=ev.created_at,
        )

    return DeliveryEventResponse.model_validate(ev)


def _serialize_delivery_detail(
    delivery: Delivery,
    reference_date: date,
    *,
    include_internal: bool = True,
) -> DeliveryDetailResponse:
    item_data = _serialize_delivery_item(
        delivery,
        reference_date,
        include_internal=include_internal,
    ).model_dump()
    ordered_events = sorted(delivery.events, key=lambda ev: (ev.created_at, ev.id))
    events_payload = [
        _serialize_event_for_viewer(ev, include_internal=include_internal)
        for ev in ordered_events
    ]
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


_YEAR_MONTH_PATTERN = re.compile(r"^(\d{4})-(0[1-9]|1[0-2])$")
_QUALITY_FLAG_PATTERN = re.compile(r"^[a-z0-9_]{2,64}$")
_VALID_DELIVERY_TYPES = {
    DeliveryType.REPORT.value,
    DeliveryType.ANALYSIS.value,
    DeliveryType.CONTENT.value,
}
_VALID_DELIVERY_STATUSES = {
    DeliveryStatus.PENDING_PLANNING.value,
    DeliveryStatus.IN_PRODUCTION.value,
    DeliveryStatus.PENDING_APPROVAL.value,
    DeliveryStatus.CHANGES_REQUESTED.value,
    DeliveryStatus.APPROVED.value,
    DeliveryStatus.CANCELLED.value,
}


def _parse_positive_int_csv(raw: str | None, param_name: str) -> list[int]:
    if raw is None or not raw.strip():
        return []
    result: list[int] = []
    for part in raw.split(","):
        token = part.strip()
        if not token:
            continue
        if not token.isdigit() or int(token) <= 0:
            raise ServiceError(
                status_code=400,
                user_message=f"Parâmetro '{param_name}' inválido. Informe IDs numéricos positivos separados por vírgula.",
                context={param_name: raw},
            )
        val = int(token)
        if val not in result:
            result.append(val)
    return result


def _parse_squad_tokens_csv(raw: str | None) -> tuple[list[int], bool]:
    if raw is None or not raw.strip():
        return [], False
    ids: list[int] = []
    include_none = False
    for part in raw.split(","):
        token = part.strip().lower()
        if not token:
            continue
        if token == "none":
            include_none = True
            continue
        if not token.isdigit() or int(token) <= 0:
            raise ServiceError(
                status_code=400,
                user_message="Parâmetro 'squad_ids' inválido. Informe IDs positivos ou 'none'.",
                context={"squad_ids": raw},
            )
        val = int(token)
        if val not in ids:
            ids.append(val)
    return ids, include_none


def _parse_assignee_tokens_csv(raw: str | None) -> tuple[list[int], bool, bool]:
    if raw is None or not raw.strip():
        return [], False, False
    ids: list[int] = []
    include_none = False
    include_inactive = False
    for part in raw.split(","):
        token = part.strip().lower()
        if not token:
            continue
        if token == "none":
            include_none = True
            continue
        if token == "inactive":
            include_inactive = True
            continue
        if not token.isdigit() or int(token) <= 0:
            raise ServiceError(
                status_code=400,
                user_message="Parâmetro 'assignee_ids' inválido. Informe IDs positivos, 'none' ou 'inactive'.",
                context={"assignee_ids": raw},
            )
        val = int(token)
        if val not in ids:
            ids.append(val)
    return ids, include_none, include_inactive


def _parse_enum_csv(raw: str | None, allowed: set[str], param_name: str) -> list[str]:
    if raw is None or not raw.strip():
        return []
    values: list[str] = []
    for part in raw.split(","):
        token = part.strip()
        if not token:
            continue
        if token not in allowed:
            raise ServiceError(
                status_code=400,
                user_message=f"Parâmetro '{param_name}' contém valor inválido: '{token}'.",
                context={param_name: raw, "allowed": sorted(allowed)},
            )
        if token not in values:
            values.append(token)
    return values


def _parse_requested_month_bounds(requested_month: str | None) -> tuple[date, date] | None:
    if requested_month is None or not requested_month.strip():
        return None
    cleaned = requested_month.strip()
    match = _YEAR_MONTH_PATTERN.match(cleaned)
    if not match:
        raise ServiceError(
            status_code=400,
            user_message="Parâmetro 'requested_month' inválido. Formato esperado: AAAA-MM (ex.: 2026-10).",
            context={"requested_month": requested_month},
        )
    year = int(match.group(1))
    month = int(match.group(2))
    start_date = date(year, month, 1)
    next_month_start = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)
    return start_date, next_month_start


def _clean_quality_flag(quality_flag: str | None) -> str | None:
    if quality_flag is None or not quality_flag.strip():
        return None
    cleaned = quality_flag.strip()
    if not _QUALITY_FLAG_PATTERN.match(cleaned):
        raise ServiceError(
            status_code=400,
            user_message="Parâmetro 'quality_flag' inválido. Informe um identificador alfanumérico válido.",
            context={"quality_flag": quality_flag},
        )
    return cleaned


_FACT_FILTER_CLAUSE = """
    NOT :block_client_quality_flag
    AND (NOT :filter_clients OR f.client_key = ANY(CAST(:client_ids AS INTEGER[])))
    AND (
        NOT :filter_squads
        OR (:include_unassigned_squad AND f.squad_key IS NULL)
        OR (CARDINALITY(CAST(:squad_ids AS INTEGER[])) > 0 AND f.squad_key = ANY(CAST(:squad_ids AS INTEGER[])))
    )
    AND (
        NOT :filter_assignees
        OR (:include_unassigned_assignee AND f.assignee_key IS NULL)
        OR (
            :include_inactive_assignee
            AND EXISTS (
                SELECT 1 FROM assignees ax
                WHERE ax.id = f.assignee_key AND ax.is_active = FALSE
            )
        )
        OR (CARDINALITY(CAST(:assignee_ids AS INTEGER[])) > 0 AND f.assignee_key = ANY(CAST(:assignee_ids AS INTEGER[])))
    )
    AND (NOT :filter_types OR f.delivery_type_key = ANY(CAST(:delivery_types AS TEXT[])))
    AND (NOT :filter_statuses OR f.status_key = ANY(CAST(:statuses AS TEXT[])))
    AND (
        CAST(:month_start AS DATE) IS NULL
        OR (f.requested_date_key >= CAST(:month_start AS DATE) AND f.requested_date_key < CAST(:month_end AS DATE))
    )
    AND (CAST(:requested_from AS DATE) IS NULL OR f.requested_date_key >= CAST(:requested_from AS DATE))
    AND (CAST(:requested_to AS DATE) IS NULL OR f.requested_date_key <= CAST(:requested_to AS DATE))
    AND (CAST(:due_from AS DATE) IS NULL OR (f.due_date_key IS NOT NULL AND f.due_date_key >= CAST(:due_from AS DATE)))
    AND (CAST(:due_to AS DATE) IS NULL OR (f.due_date_key IS NOT NULL AND f.due_date_key <= CAST(:due_to AS DATE)))
    AND (CAST(:revisions_min AS INTEGER) IS NULL OR COALESCE(f.revision_count, 0) >= CAST(:revisions_min AS INTEGER))
    AND (CAST(:revisions_max AS INTEGER) IS NULL OR COALESCE(f.revision_count, 0) <= CAST(:revisions_max AS INTEGER))
    AND (CAST(:id_min AS INTEGER) IS NULL OR COALESCE(f.legacy_id, f.delivery_id) >= CAST(:id_min AS INTEGER))
    AND (CAST(:id_max AS INTEGER) IS NULL OR COALESCE(f.legacy_id, f.delivery_id) <= CAST(:id_max AS INTEGER))
    AND (
        CAST(:id_search_like AS VARCHAR) IS NULL
        OR CAST(COALESCE(f.legacy_id, f.delivery_id) AS TEXT) ILIKE CAST(:id_search_like AS VARCHAR)
        OR CAST(f.delivery_id AS TEXT) ILIKE CAST(:id_search_like AS VARCHAR)
    )
    AND (
        CAST(:title_like AS VARCHAR) IS NULL
        OR f.title ILIKE CAST(:title_like AS VARCHAR)
        OR COALESCE(f.raw_subtype, '') ILIKE CAST(:title_like AS VARCHAR)
    )
    AND (
        CAST(:has_delivery_url AS BOOLEAN) IS NULL
        OR (
            CAST(:has_delivery_url AS BOOLEAN) = TRUE
            AND EXISTS (
                SELECT 1 FROM deliveries dx
                WHERE dx.id = f.delivery_id AND dx.delivery_url IS NOT NULL AND dx.delivery_url <> ''
            )
        )
        OR (
            CAST(:has_delivery_url AS BOOLEAN) = FALSE
            AND NOT EXISTS (
                SELECT 1 FROM deliveries dx
                WHERE dx.id = f.delivery_id AND dx.delivery_url IS NOT NULL AND dx.delivery_url <> ''
            )
        )
    )
    AND (
        CAST(:quality_flag AS VARCHAR) IS NULL
        OR (
            jsonb_typeof(f.quality_flags) = 'array'
            AND f.quality_flags @> jsonb_build_array(CAST(:quality_flag AS TEXT))
        )
    )
    AND (
        CAST(:search_like AS VARCHAR) IS NULL
        OR f.title ILIKE CAST(:search_like AS VARCHAR)
        OR dc.client_name ILIKE CAST(:search_like AS VARCHAR)
        OR COALESCE(f.raw_subtype, '') ILIKE CAST(:search_like AS VARCHAR)
        OR (
            CAST(:numeric_search AS INTEGER) IS NOT NULL
            AND (f.legacy_id = CAST(:numeric_search AS INTEGER) OR f.delivery_id = CAST(:numeric_search AS INTEGER))
        )
    )
"""


def _build_fact_filter_context(
    current_user: User,
    *,
    reference_date: date | None = None,
    client_id: int | None = None,
    client_ids: str | None = None,
    squad_id: int | None = None,
    squad_ids: str | None = None,
    unassigned_squad_only: bool = False,
    assignee_id: int | None = None,
    assignee_ids: str | None = None,
    delivery_type: str | None = None,
    status: str | None = None,
    requested_month: str | None = None,
    requested_from: date | None = None,
    requested_to: date | None = None,
    due_from: date | None = None,
    due_to: date | None = None,
    revisions_min: int | None = None,
    revisions_max: int | None = None,
    id_min: int | None = None,
    id_max: int | None = None,
    id_search: str | None = None,
    title_search: str | None = None,
    has_delivery_url: bool | None = None,
    quality_flag: str | None = None,
    search: str | None = None,
) -> tuple[date, bool, int | None, dict[str, Any]]:
    resolved_ref = reference_date or date.today()
    is_analyst = current_user.role == UserRole.ANALYST.value
    scoped_client_id = _resolve_scoped_client_id(current_user, client_id)
    month_bounds = _parse_requested_month_bounds(requested_month)
    cleaned_quality_flag = _clean_quality_flag(quality_flag)

    parsed_client_ids = _parse_positive_int_csv(client_ids, "client_ids")
    if not is_analyst:
        effective_client_ids = [scoped_client_id] if scoped_client_id is not None else []
        filter_clients = True
    else:
        combined_clients = list(parsed_client_ids)
        if client_id is not None and client_id not in combined_clients:
            combined_clients.append(client_id)
        effective_client_ids = combined_clients
        filter_clients = len(effective_client_ids) > 0

    parsed_squad_ids, csv_unassigned_squad = _parse_squad_tokens_csv(squad_ids)
    if is_analyst:
        combined_squads = list(parsed_squad_ids)
        if squad_id is not None and not unassigned_squad_only and squad_id not in combined_squads:
            combined_squads.append(squad_id)
        effective_unassigned_squad = bool(unassigned_squad_only or csv_unassigned_squad)
        effective_squad_ids = combined_squads
        filter_squads = effective_unassigned_squad or len(effective_squad_ids) > 0
    else:
        effective_squad_ids = []
        effective_unassigned_squad = False
        filter_squads = False

    parsed_assignee_ids, csv_unassigned_assignee, csv_inactive_assignee = _parse_assignee_tokens_csv(
        assignee_ids
    )
    if is_analyst:
        combined_assignees = list(parsed_assignee_ids)
        if assignee_id is not None and assignee_id not in combined_assignees:
            combined_assignees.append(assignee_id)
        effective_assignee_ids = combined_assignees
        effective_unassigned_assignee = csv_unassigned_assignee
        effective_inactive_assignee = csv_inactive_assignee
        filter_assignees = (
            effective_unassigned_assignee
            or effective_inactive_assignee
            or len(effective_assignee_ids) > 0
        )
    else:
        effective_assignee_ids = []
        effective_unassigned_assignee = False
        effective_inactive_assignee = False
        filter_assignees = False

    parsed_types = _parse_enum_csv(delivery_type, _VALID_DELIVERY_TYPES, "delivery_type")
    parsed_statuses = _parse_enum_csv(status, _VALID_DELIVERY_STATUSES, "status")

    effective_quality_flag = cleaned_quality_flag if is_analyst else None
    cleaned_search = search.strip() if search and search.strip() else None
    search_like = f"%{cleaned_search}%" if cleaned_search else None
    numeric_search = (
        int(cleaned_search.lstrip("#").strip())
        if cleaned_search and cleaned_search.lstrip("#").strip().isdigit()
        else None
    )

    cleaned_title = title_search.strip() if title_search and title_search.strip() else None
    title_like = f"%{cleaned_title}%" if cleaned_title else None

    cleaned_id_search = (
        id_search.strip().lstrip("#").strip()
        if id_search and id_search.strip().lstrip("#").strip()
        else None
    )
    id_search_like = f"%{cleaned_id_search}%" if cleaned_id_search else None

    params: dict[str, Any] = {
        "ref_date": resolved_ref,
        "filter_clients": filter_clients,
        "client_ids": effective_client_ids,
        "filter_squads": filter_squads,
        "squad_ids": effective_squad_ids,
        "include_unassigned_squad": effective_unassigned_squad,
        "filter_assignees": filter_assignees,
        "assignee_ids": effective_assignee_ids,
        "include_unassigned_assignee": effective_unassigned_assignee,
        "include_inactive_assignee": effective_inactive_assignee,
        "filter_types": len(parsed_types) > 0,
        "delivery_types": parsed_types,
        "filter_statuses": len(parsed_statuses) > 0,
        "statuses": parsed_statuses,
        "month_start": month_bounds[0] if month_bounds else None,
        "month_end": month_bounds[1] if month_bounds else None,
        "requested_from": requested_from,
        "requested_to": requested_to,
        "due_from": due_from,
        "due_to": due_to,
        "revisions_min": revisions_min,
        "revisions_max": revisions_max,
        "id_min": id_min,
        "id_max": id_max,
        "id_search_like": id_search_like,
        "title_like": title_like,
        "has_delivery_url": has_delivery_url,
        "quality_flag": effective_quality_flag,
        "block_client_quality_flag": bool(cleaned_quality_flag and not is_analyst),
        "search_like": search_like,
        "numeric_search": numeric_search,
    }
    return resolved_ref, is_analyst, scoped_client_id, params


_CLIENT_SUMMARIES_CTE = f"""
    WITH client_metrics AS (
        SELECT
            dc.client_key AS client_id,
            dc.client_name,
            COUNT(f.delivery_id) AS total_deliveries,
            COUNT(f.delivery_id) FILTER (WHERE NOT ds.is_terminal) AS open_deliveries,
            COUNT(f.delivery_id) FILTER (
                WHERE NOT ds.is_terminal
                  AND f.due_date_key IS NOT NULL
                  AND f.due_date_key < :ref_date
            ) AS currently_overdue,
            COUNT(f.delivery_id) FILTER (
                WHERE f.status_key IN ('pending_planning', 'pending_approval')
            ) AS awaiting_client_action,
            ROUND(
                100.0 * COUNT(f.delivery_id) FILTER (
                    WHERE f.status_key = 'approved'
                      AND f.due_date_key IS NOT NULL
                      AND f.delivered_date_key IS NOT NULL
                      AND f.delivered_date_key <= f.due_date_key
                ) / NULLIF(
                    COUNT(f.delivery_id) FILTER (
                        WHERE f.status_key = 'approved'
                          AND f.due_date_key IS NOT NULL
                          AND f.delivered_date_key IS NOT NULL
                    ),
                    0
                ),
                1
            ) AS on_time_rate_pct
        FROM dim_client dc
        JOIN fact_deliveries f ON f.client_key = dc.client_key
        JOIN dim_status ds ON ds.status_key = f.status_key
        WHERE {_FACT_FILTER_CLAUSE}
        GROUP BY dc.client_key, dc.client_name
    )
"""

_CLIENT_SUMMARIES_POST_FILTER = """
    (NOT :filter_table_clients OR cm.client_id = ANY(CAST(:table_client_ids AS INTEGER[])))
    AND (CAST(:table_client_like AS VARCHAR) IS NULL OR cm.client_name ILIKE CAST(:table_client_like AS VARCHAR))
    AND (CAST(:open_min AS INTEGER) IS NULL OR cm.open_deliveries >= CAST(:open_min AS INTEGER))
    AND (CAST(:open_max AS INTEGER) IS NULL OR cm.open_deliveries <= CAST(:open_max AS INTEGER))
    AND (CAST(:overdue_min AS INTEGER) IS NULL OR cm.currently_overdue >= CAST(:overdue_min AS INTEGER))
    AND (CAST(:overdue_max AS INTEGER) IS NULL OR cm.currently_overdue <= CAST(:overdue_max AS INTEGER))
    AND (CAST(:awaiting_min AS INTEGER) IS NULL OR cm.awaiting_client_action >= CAST(:awaiting_min AS INTEGER))
    AND (CAST(:awaiting_max AS INTEGER) IS NULL OR cm.awaiting_client_action <= CAST(:awaiting_max AS INTEGER))
    AND (CAST(:ontime_min AS NUMERIC) IS NULL OR (cm.on_time_rate_pct IS NOT NULL AND cm.on_time_rate_pct >= CAST(:ontime_min AS NUMERIC)))
    AND (CAST(:ontime_max AS NUMERIC) IS NULL OR (cm.on_time_rate_pct IS NOT NULL AND cm.on_time_rate_pct <= CAST(:ontime_max AS NUMERIC)))
"""


def _default_client_table_params() -> dict[str, Any]:
    return {
        "filter_table_clients": False,
        "table_client_ids": [],
        "table_client_like": None,
        "open_min": None,
        "open_max": None,
        "overdue_min": None,
        "overdue_max": None,
        "awaiting_min": None,
        "awaiting_max": None,
        "ontime_min": None,
        "ontime_max": None,
    }


def _resolve_client_summary_order_sql(sort_by: str, sort_dir: str) -> str:
    direction = "DESC" if sort_dir == "desc" else "ASC"
    nulls_clause = "NULLS LAST"
    if sort_by == "client_name":
        return f"cm.client_name {direction}, cm.client_id ASC"
    if sort_by == "open_deliveries":
        return f"cm.open_deliveries {direction}, cm.currently_overdue DESC, cm.client_name ASC"
    if sort_by == "currently_overdue":
        return f"cm.currently_overdue {direction}, cm.open_deliveries DESC, cm.client_name ASC"
    if sort_by == "awaiting_client_action":
        return f"cm.awaiting_client_action {direction}, cm.currently_overdue DESC, cm.client_name ASC"
    if sort_by == "on_time_rate_pct":
        return f"cm.on_time_rate_pct {direction} {nulls_clause}, cm.currently_overdue DESC, cm.client_name ASC"
    return "cm.currently_overdue DESC, cm.open_deliveries DESC, cm.total_deliveries DESC, cm.client_name ASC, cm.client_id ASC"


def _query_client_summaries(
    db: Session,
    params: dict[str, Any],
    *,
    limit: int,
    offset: int = 0,
    sort_by: str = "default",
    sort_dir: str = "desc",
) -> list[ClientSummaryItem]:
    order_sql = _resolve_client_summary_order_sql(sort_by, sort_dir)
    query_params = {**_default_client_table_params(), **params, "row_limit": limit, "row_offset": offset}
    client_rows = db.execute(
        text(
            f"""
            {_CLIENT_SUMMARIES_CTE}
            SELECT
                cm.client_id,
                cm.client_name,
                cm.total_deliveries,
                cm.open_deliveries,
                cm.currently_overdue,
                cm.awaiting_client_action,
                cm.on_time_rate_pct
            FROM client_metrics cm
            WHERE {_CLIENT_SUMMARIES_POST_FILTER}
            ORDER BY {order_sql}
            LIMIT :row_limit OFFSET :row_offset
            """
        ),
        query_params,
    ).mappings().all()

    return [
        ClientSummaryItem(
            client_id=int(row["client_id"]),
            client_name=str(row["client_name"]),
            total_deliveries=int(row["total_deliveries"]),
            open_deliveries=int(row["open_deliveries"]),
            currently_overdue=int(row["currently_overdue"]),
            awaiting_client_action=int(row["awaiting_client_action"]),
            on_time_rate_pct=(
                float(row["on_time_rate_pct"]) if row["on_time_rate_pct"] is not None else None
            ),
        )
        for row in client_rows
    ]


def list_dashboard_clients(
    db: Session,
    current_user: User,
    *,
    page: int = 1,
    page_size: int = 10,
    reference_date: date | None = None,
    client_id: int | None = None,
    client_ids: str | None = None,
    squad_id: int | None = None,
    squad_ids: str | None = None,
    unassigned_squad_only: bool = False,
    assignee_id: int | None = None,
    assignee_ids: str | None = None,
    delivery_type: str | None = None,
    status: str | None = None,
    requested_month: str | None = None,
    requested_from: date | None = None,
    requested_to: date | None = None,
    due_from: date | None = None,
    due_to: date | None = None,
    revisions_min: int | None = None,
    revisions_max: int | None = None,
    id_min: int | None = None,
    id_max: int | None = None,
    id_search: str | None = None,
    title_search: str | None = None,
    has_delivery_url: bool | None = None,
    quality_flag: str | None = None,
    search: str | None = None,
    table_client_ids: str | None = None,
    table_client_search: str | None = None,
    open_min: int | None = None,
    open_max: int | None = None,
    overdue_min: int | None = None,
    overdue_max: int | None = None,
    awaiting_min: int | None = None,
    awaiting_max: int | None = None,
    ontime_min: float | None = None,
    ontime_max: float | None = None,
    sort_by: str = "default",
    sort_dir: str = "desc",
) -> PaginatedClientSummariesResponse:
    _ensure_analyst_role(current_user, action="list_dashboard_clients")
    resolved_ref, _, _, base_params = _build_fact_filter_context(
        current_user,
        reference_date=reference_date,
        client_id=client_id,
        client_ids=client_ids,
        squad_id=squad_id,
        squad_ids=squad_ids,
        unassigned_squad_only=unassigned_squad_only,
        assignee_id=assignee_id,
        assignee_ids=assignee_ids,
        delivery_type=delivery_type,
        status=status,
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

    parsed_table_clients = _parse_positive_int_csv(table_client_ids, "table_client_ids")
    cleaned_table_search = (
        table_client_search.strip() if table_client_search and table_client_search.strip() else None
    )
    params = {
        **base_params,
        "filter_table_clients": len(parsed_table_clients) > 0,
        "table_client_ids": parsed_table_clients,
        "table_client_like": f"%{cleaned_table_search}%" if cleaned_table_search else None,
        "open_min": open_min,
        "open_max": open_max,
        "overdue_min": overdue_min,
        "overdue_max": overdue_max,
        "awaiting_min": awaiting_min,
        "awaiting_max": awaiting_max,
        "ontime_min": ontime_min,
        "ontime_max": ontime_max,
    }

    total = int(
        db.execute(
            text(
                f"""
                {_CLIENT_SUMMARIES_CTE}
                SELECT COUNT(*) AS total_clients
                FROM client_metrics cm
                WHERE {_CLIENT_SUMMARIES_POST_FILTER}
                """
            ),
            params,
        ).scalar()
        or 0
    )
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 0
    items = _query_client_summaries(
        db,
        params,
        limit=page_size,
        offset=(page - 1) * page_size,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )

    return PaginatedClientSummariesResponse(
        page=page,
        page_size=page_size,
        total=total,
        total_pages=total_pages,
        reference_date=resolved_ref,
        items=items,
    )


def get_dashboard_summary(
    db: Session,
    current_user: User,
    reference_date: date | None = None,
    client_id: int | None = None,
    client_ids: str | None = None,
    squad_id: int | None = None,
    squad_ids: str | None = None,
    unassigned_squad_only: bool = False,
    assignee_id: int | None = None,
    assignee_ids: str | None = None,
    delivery_type: str | None = None,
    status: str | None = None,
    requested_month: str | None = None,
    requested_from: date | None = None,
    requested_to: date | None = None,
    due_from: date | None = None,
    due_to: date | None = None,
    revisions_min: int | None = None,
    revisions_max: int | None = None,
    id_min: int | None = None,
    id_max: int | None = None,
    id_search: str | None = None,
    title_search: str | None = None,
    has_delivery_url: bool | None = None,
    quality_flag: str | None = None,
    search: str | None = None,
) -> DashboardSummaryResponse:
    resolved_ref, is_analyst, scoped_client_id, params = _build_fact_filter_context(
        current_user,
        reference_date=reference_date,
        client_id=client_id,
        client_ids=client_ids,
        squad_id=squad_id,
        squad_ids=squad_ids,
        unassigned_squad_only=unassigned_squad_only,
        assignee_id=assignee_id,
        assignee_ids=assignee_ids,
        delivery_type=delivery_type,
        status=status,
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
    fact_filter_clause = _FACT_FILTER_CLAUSE

    kpi_row = db.execute(
        text(
            f"""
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
                COUNT(*) FILTER (
                    WHERE f.needs_reassignment = TRUE
                       OR f.status_key IN ('in_production', 'changes_requested')
                ) AS analyst_action_count,
                COUNT(*) FILTER (WHERE f.is_delivered_late = TRUE) AS delivered_late_historical,
                COUNT(*) FILTER (WHERE f.status_key = 'approved') AS approved_total,
                COUNT(*) FILTER (WHERE f.status_key = 'cancelled') AS cancelled_total,
                ROUND(
                    AVG(f.lead_time_days) FILTER (
                        WHERE f.lead_time_days IS NOT NULL AND f.lead_time_days >= 0
                    )::numeric,
                    1
                ) AS avg_lead_time_days,
                ROUND(
                    100.0 * COUNT(*) FILTER (
                        WHERE f.status_key = 'approved'
                          AND f.due_date_key IS NOT NULL
                          AND f.delivered_date_key IS NOT NULL
                          AND f.delivered_date_key <= f.due_date_key
                    ) / NULLIF(
                        COUNT(*) FILTER (
                            WHERE f.status_key = 'approved'
                              AND f.due_date_key IS NOT NULL
                              AND f.delivered_date_key IS NOT NULL
                        ),
                        0
                    ),
                    1
                ) AS on_time_rate_pct,
                ROUND(AVG(f.revision_count)::numeric, 2) AS avg_revisions,
                COUNT(*) FILTER (WHERE f.has_quality_anomaly = TRUE) AS quality_anomalies_count
            FROM fact_deliveries f
            JOIN dim_status ds ON ds.status_key = f.status_key
            JOIN dim_client dc ON dc.client_key = f.client_key
            WHERE {fact_filter_clause}
            """
        ),
        params,
    ).mappings().one()

    squad_rows = db.execute(
        text(
            f"""
            WITH filtered_facts AS (
                SELECT f.*, ds.is_terminal
                FROM fact_deliveries f
                JOIN dim_status ds ON ds.status_key = f.status_key
                JOIN dim_client dc ON dc.client_key = f.client_key
                WHERE {fact_filter_clause}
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
            f"""
            WITH filtered_facts AS (
                SELECT f.*, ds.is_terminal
                FROM fact_deliveries f
                JOIN dim_status ds ON ds.status_key = f.status_key
                JOIN dim_client dc ON dc.client_key = f.client_key
                WHERE {fact_filter_clause}
            )
            SELECT
                dt.delivery_type_key AS delivery_type,
                dt.label_pt,
                COUNT(ff.delivery_id) AS total_deliveries,
                COUNT(ff.delivery_id) FILTER (WHERE NOT ff.is_terminal) AS open_deliveries,
                COUNT(ff.delivery_id) FILTER (
                    WHERE NOT ff.is_terminal
                      AND ff.due_date_key IS NOT NULL
                      AND ff.due_date_key < :ref_date
                ) AS currently_overdue,
                COUNT(ff.delivery_id) FILTER (WHERE ff.is_delivered_late = TRUE) AS delivered_late_historical
            FROM dim_delivery_type dt
            LEFT JOIN filtered_facts ff ON ff.delivery_type_key = dt.delivery_type_key
            GROUP BY dt.delivery_type_key, dt.label_pt
            ORDER BY dt.delivery_type_key ASC
            """
        ),
        params,
    ).mappings().all()

    status_rows = db.execute(
        text(
            f"""
            WITH filtered_facts AS (
                SELECT f.*
                FROM fact_deliveries f
                JOIN dim_client dc ON dc.client_key = f.client_key
                WHERE {fact_filter_clause}
            )
            SELECT
                ds.status_key AS status,
                ds.label_pt,
                ds.is_terminal,
                ds.funnel_order,
                COUNT(ff.delivery_id) AS count
            FROM dim_status ds
            LEFT JOIN filtered_facts ff ON ff.status_key = ds.status_key
            GROUP BY ds.status_key, ds.label_pt, ds.is_terminal, ds.funnel_order
            ORDER BY ds.funnel_order ASC
            """
        ),
        params,
    ).mappings().all()

    trend_rows = db.execute(
        text(
            f"""
            SELECT
                TO_CHAR(f.requested_date_key, 'YYYY-MM') AS year_month,
                COUNT(*) AS requested_count,
                COUNT(*) FILTER (WHERE f.status_key = 'approved') AS approved_count,
                COUNT(*) FILTER (
                    WHERE f.status_key = 'approved' AND f.is_delivered_late = FALSE
                ) AS on_time_approved_count,
                COUNT(*) FILTER (WHERE f.is_delivered_late = TRUE) AS late_approved_count
            FROM fact_deliveries f
            JOIN dim_client dc ON dc.client_key = f.client_key
            WHERE {fact_filter_clause}
            GROUP BY TO_CHAR(f.requested_date_key, 'YYYY-MM')
            ORDER BY year_month DESC
            LIMIT 12
            """
        ),
        params,
    ).mappings().all()
    ordered_trend_rows = list(reversed(trend_rows))

    top_clients_payload: list[ClientSummaryItem] = []
    import_batch_payload: ImportBatchSummary | None = None

    if is_analyst:
        top_clients_payload = _query_client_summaries(db, params, limit=12)

        latest_batch = db.scalar(
            select(ImportBatch).order_by(ImportBatch.imported_at.desc(), ImportBatch.id.desc()).limit(1)
        )
        if latest_batch is not None:
            raw_summary = latest_batch.anomalies_summary or {}
            nested_flags = raw_summary.get("quality_flag_counts")
            source_counts = nested_flags if isinstance(nested_flags, dict) else raw_summary
            normalized_summary = {
                str(k): int(v) for k, v in source_counts.items() if isinstance(v, (int, float))
            }
            import_batch_payload = ImportBatchSummary(
                id=latest_batch.id,
                source_file=latest_batch.source_file,
                raw_row_count=latest_batch.raw_row_count,
                deduplicated_row_count=latest_batch.deduplicated_row_count,
                imported_at=latest_batch.imported_at,
                anomalies_summary=normalized_summary,
            )

    return DashboardSummaryResponse(
        reference_date=resolved_ref,
        scoped_client_id=scoped_client_id,
        total_deliveries=int(kpi_row["total_deliveries"]),
        open_deliveries=int(kpi_row["open_deliveries"]),
        currently_overdue=int(kpi_row["currently_overdue"]),
        on_track_open=int(kpi_row["on_track_open"]),
        awaiting_client_action=int(kpi_row["awaiting_client_action"]),
        needs_reassignment=int(kpi_row["needs_reassignment"]) if is_analyst else 0,
        analyst_action_count=int(kpi_row["analyst_action_count"]) if is_analyst else 0,
        delivered_late_historical=int(kpi_row["delivered_late_historical"]),
        approved_total=int(kpi_row["approved_total"]),
        cancelled_total=int(kpi_row["cancelled_total"]),
        avg_lead_time_days=(
            float(kpi_row["avg_lead_time_days"]) if kpi_row["avg_lead_time_days"] is not None else None
        ),
        on_time_rate_pct=(
            float(kpi_row["on_time_rate_pct"]) if kpi_row["on_time_rate_pct"] is not None else None
        ),
        avg_revisions=(
            float(kpi_row["avg_revisions"]) if kpi_row["avg_revisions"] is not None else None
        ),
        quality_anomalies_count=int(kpi_row["quality_anomalies_count"]) if is_analyst else 0,
        by_squad=[
            SquadBreakdownItem(
                squad_name=str(row["squad_name"]),
                total_deliveries=int(row["total_deliveries"]),
                open_deliveries=int(row["open_deliveries"]),
                currently_overdue=int(row["currently_overdue"]),
                delivered_late_historical=int(row["delivered_late_historical"]),
                needs_reassignment=int(row["needs_reassignment"]) if is_analyst else 0,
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
        monthly_trend=[
            MonthlyTrendItem(
                year_month=str(row["year_month"]),
                requested_count=int(row["requested_count"]),
                approved_count=int(row["approved_count"]),
                on_time_approved_count=int(row["on_time_approved_count"]),
                late_approved_count=int(row["late_approved_count"]),
            )
            for row in ordered_trend_rows
        ],
        top_clients=top_clients_payload,
        import_batch=import_batch_payload,
    )


def _build_delivery_order_clauses(
    sort_by: str,
    sort_dir: str,
    *,
    is_analyst: bool = True,
) -> list[Any]:
    is_desc = sort_dir == "desc"
    if sort_by == "due_date":
        primary = Delivery.due_date.desc().nulls_last() if is_desc else Delivery.due_date.asc().nulls_last()
        return [primary, Delivery.id.desc()]
    if sort_by == "requested_date":
        primary = Delivery.requested_date.desc() if is_desc else Delivery.requested_date.asc()
        return [primary, Delivery.id.desc()]
    if sort_by == "delivered_date":
        primary = (
            Delivery.delivered_date.desc().nulls_last()
            if is_desc
            else Delivery.delivered_date.asc().nulls_last()
        )
        return [primary, Delivery.id.desc()]
    if sort_by == "client" and is_analyst:
        primary = Client.name.desc() if is_desc else Client.name.asc()
        return [primary, Delivery.due_date.asc().nulls_last(), Delivery.id.desc()]
    if sort_by == "owner" and is_analyst:
        primary = (
            Assignee.name.desc().nulls_last()
            if is_desc
            else Assignee.name.asc().nulls_last()
        )
        return [primary, Delivery.due_date.asc().nulls_last(), Delivery.id.desc()]
    if sort_by == "title":
        title_expr = func.lower(Delivery.title)
        primary = title_expr.desc() if is_desc else title_expr.asc()
        return [primary, Delivery.id.desc()]
    if sort_by == "type":
        type_expr = case(
            (Delivery.delivery_type == DeliveryType.ANALYSIS.value, 1),
            (Delivery.delivery_type == DeliveryType.CONTENT.value, 2),
            else_=3,
        )
        primary = type_expr.desc() if is_desc else type_expr.asc()
        return [primary, Delivery.due_date.asc().nulls_last(), Delivery.id.desc()]
    if sort_by == "status":
        funnel_expr = case(
            (Delivery.status == DeliveryStatus.PENDING_PLANNING.value, 1),
            (Delivery.status == DeliveryStatus.IN_PRODUCTION.value, 2),
            (Delivery.status == DeliveryStatus.PENDING_APPROVAL.value, 3),
            (Delivery.status == DeliveryStatus.CHANGES_REQUESTED.value, 4),
            (Delivery.status == DeliveryStatus.APPROVED.value, 5),
            else_=6,
        )
        primary = funnel_expr.desc() if is_desc else funnel_expr.asc()
        return [primary, Delivery.due_date.asc().nulls_last(), Delivery.id.desc()]
    if sort_by == "revisions":
        rev_expr = func.coalesce(Delivery.revision_count, 0)
        primary = rev_expr.desc() if is_desc else rev_expr.asc()
        return [primary, Delivery.id.desc()]
    if sort_by == "id":
        code_expr = func.coalesce(Delivery.legacy_id, Delivery.id)
        return [code_expr.desc() if is_desc else code_expr.asc()]

    return [
        case((Delivery.status.in_(TERMINAL_STATUSES), 1), else_=0).asc(),
        Delivery.due_date.asc().nulls_last(),
        Delivery.id.desc(),
    ]


def list_deliveries(
    db: Session,
    current_user: User,
    *,
    page: int = 1,
    page_size: int = 25,
    search: str | None = None,
    client_id: int | None = None,
    client_ids: str | None = None,
    squad_id: int | None = None,
    squad_ids: str | None = None,
    unassigned_squad_only: bool = False,
    assignee_id: int | None = None,
    assignee_ids: str | None = None,
    delivery_type: str | None = None,
    status: str | None = None,
    requested_month: str | None = None,
    requested_from: date | None = None,
    requested_to: date | None = None,
    due_from: date | None = None,
    due_to: date | None = None,
    revisions_min: int | None = None,
    revisions_max: int | None = None,
    id_min: int | None = None,
    id_max: int | None = None,
    id_search: str | None = None,
    title_search: str | None = None,
    has_delivery_url: bool | None = None,
    overdue_only: bool = False,
    on_track_only: bool = False,
    delivered_late_only: bool = False,
    delivered_on_time_only: bool = False,
    awaiting_client_only: bool = False,
    needs_reassignment_only: bool = False,
    has_active_assignee_only: bool = False,
    changes_scope: str | None = None,
    has_quality_flags: bool = False,
    quality_flag: str | None = None,
    open_only: bool = False,
    sort_by: str = "priority",
    sort_dir: str = "asc",
    reference_date: date | None = None,
) -> PaginatedDeliveriesResponse:
    resolved_ref = reference_date or date.today()
    is_analyst = current_user.role == UserRole.ANALYST.value
    scoped_client_id = _resolve_scoped_client_id(current_user, client_id)
    month_bounds = _parse_requested_month_bounds(requested_month)
    cleaned_quality_flag = _clean_quality_flag(quality_flag)

    parsed_client_ids = _parse_positive_int_csv(client_ids, "client_ids")
    parsed_squad_ids, csv_unassigned_squad = _parse_squad_tokens_csv(squad_ids)
    parsed_assignee_ids, csv_unassigned_assignee, csv_inactive_assignee = _parse_assignee_tokens_csv(
        assignee_ids
    )
    parsed_types = _parse_enum_csv(delivery_type, _VALID_DELIVERY_TYPES, "delivery_type")
    parsed_statuses = _parse_enum_csv(status, _VALID_DELIVERY_STATUSES, "status")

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

    if not is_analyst:
        stmt = stmt.where(Delivery.client_id == scoped_client_id)
    else:
        combined_clients = list(parsed_client_ids)
        if client_id is not None and client_id not in combined_clients:
            combined_clients.append(client_id)
        if combined_clients:
            stmt = stmt.where(Delivery.client_id.in_(combined_clients))

    if is_analyst:
        combined_squads = list(parsed_squad_ids)
        if squad_id is not None and not unassigned_squad_only and squad_id not in combined_squads:
            combined_squads.append(squad_id)
        include_null_squad = bool(unassigned_squad_only or csv_unassigned_squad)
        if combined_squads and include_null_squad:
            stmt = stmt.where(or_(Delivery.squad_id.in_(combined_squads), Delivery.squad_id.is_(None)))
        elif include_null_squad:
            stmt = stmt.where(Delivery.squad_id.is_(None))
        elif combined_squads:
            stmt = stmt.where(Delivery.squad_id.in_(combined_squads))

        combined_assignees = list(parsed_assignee_ids)
        if assignee_id is not None and assignee_id not in combined_assignees:
            combined_assignees.append(assignee_id)
        assignee_clauses = []
        if combined_assignees:
            assignee_clauses.append(Delivery.assignee_id.in_(combined_assignees))
        if csv_unassigned_assignee:
            assignee_clauses.append(Delivery.assignee_id.is_(None))
        if csv_inactive_assignee:
            assignee_clauses.append(Assignee.is_active.is_(False))
        if assignee_clauses:
            stmt = stmt.where(or_(*assignee_clauses))

    if parsed_types:
        stmt = stmt.where(Delivery.delivery_type.in_(parsed_types))
    if parsed_statuses:
        stmt = stmt.where(Delivery.status.in_(parsed_statuses))

    if month_bounds is not None:
        stmt = stmt.where(
            Delivery.requested_date >= month_bounds[0],
            Delivery.requested_date < month_bounds[1],
        )
    if requested_from is not None:
        stmt = stmt.where(Delivery.requested_date >= requested_from)
    if requested_to is not None:
        stmt = stmt.where(Delivery.requested_date <= requested_to)
    if due_from is not None:
        stmt = stmt.where(Delivery.due_date.is_not(None), Delivery.due_date >= due_from)
    if due_to is not None:
        stmt = stmt.where(Delivery.due_date.is_not(None), Delivery.due_date <= due_to)

    if revisions_min is not None:
        stmt = stmt.where(func.coalesce(Delivery.revision_count, 0) >= revisions_min)
    if revisions_max is not None:
        stmt = stmt.where(func.coalesce(Delivery.revision_count, 0) <= revisions_max)

    code_col = func.coalesce(Delivery.legacy_id, Delivery.id)
    if id_min is not None:
        stmt = stmt.where(code_col >= id_min)
    if id_max is not None:
        stmt = stmt.where(code_col <= id_max)
    if id_search is not None and id_search.strip().lstrip("#").strip():
        cleaned_id_q = id_search.strip().lstrip("#").strip()
        id_like = f"%{cleaned_id_q}%"
        stmt = stmt.where(
            or_(
                cast(code_col, String).ilike(id_like),
                cast(Delivery.id, String).ilike(id_like),
            )
        )

    if title_search is not None and title_search.strip():
        t_like = f"%{title_search.strip()}%"
        stmt = stmt.where(
            or_(
                Delivery.title.ilike(t_like),
                Delivery.raw_subtype.ilike(t_like),
            )
        )

    if has_delivery_url is True:
        stmt = stmt.where(Delivery.delivery_url.is_not(None), Delivery.delivery_url != "")
    elif has_delivery_url is False:
        stmt = stmt.where(or_(Delivery.delivery_url.is_(None), Delivery.delivery_url == ""))

    if open_only:
        stmt = stmt.where(Delivery.status.notin_(TERMINAL_STATUSES))

    if overdue_only:
        stmt = stmt.where(
            Delivery.status.notin_(TERMINAL_STATUSES),
            Delivery.due_date.is_not(None),
            Delivery.due_date < resolved_ref,
        )
    if on_track_only:
        stmt = stmt.where(
            Delivery.status.notin_(TERMINAL_STATUSES),
            or_(Delivery.due_date.is_(None), Delivery.due_date >= resolved_ref),
        )
    if delivered_late_only:
        stmt = stmt.where(
            Delivery.status == DeliveryStatus.APPROVED.value,
            Delivery.delivered_date.is_not(None),
            Delivery.due_date.is_not(None),
            Delivery.delivered_date > Delivery.due_date,
        )
    if delivered_on_time_only:
        stmt = stmt.where(
            Delivery.status == DeliveryStatus.APPROVED.value,
            or_(
                Delivery.delivered_date.is_(None),
                Delivery.due_date.is_(None),
                Delivery.delivered_date <= Delivery.due_date,
            ),
        )
    if awaiting_client_only:
        stmt = stmt.where(Delivery.status.in_(AWAITING_CLIENT_STATUSES))
    if needs_reassignment_only:
        if is_analyst:
            stmt = stmt.where(
                Delivery.status.notin_(TERMINAL_STATUSES),
                or_(Delivery.assignee_id.is_(None), Assignee.is_active.is_(False)),
            )
        else:
            stmt = stmt.where(Delivery.id == -1)
    if has_active_assignee_only:
        if is_analyst:
            stmt = stmt.where(
                Delivery.assignee_id.is_not(None),
                Assignee.is_active.is_(True),
            )
        else:
            stmt = stmt.where(Delivery.id == -1)
    if changes_scope == "planning":
        stmt = stmt.where(
            Delivery.status == DeliveryStatus.CHANGES_REQUESTED.value,
            Delivery.planning_approval_status == ApprovalStatus.REJECTED.value,
        )
    elif changes_scope == "final":
        stmt = stmt.where(
            Delivery.status == DeliveryStatus.CHANGES_REQUESTED.value,
            Delivery.planning_approval_status != ApprovalStatus.REJECTED.value,
        )
    if has_quality_flags:
        if is_analyst:
            stmt = stmt.where(
                text(
                    "jsonb_typeof(deliveries.quality_flags) = 'array' "
                    "AND jsonb_array_length(deliveries.quality_flags) > 0"
                )
            )
        else:
            stmt = stmt.where(Delivery.id == -1)
    if cleaned_quality_flag is not None:
        if is_analyst:
            stmt = stmt.where(
                func.jsonb_typeof(cast(Delivery.quality_flags, JSONB)) == "array",
                cast(Delivery.quality_flags, JSONB).contains([cleaned_quality_flag]),
            )
        else:
            stmt = stmt.where(Delivery.id == -1)

    if search is not None and search.strip():
        cleaned_search = search.strip()
        like_pattern = f"%{cleaned_search}%"
        search_clauses = [
            Delivery.title.ilike(like_pattern),
            Client.name.ilike(like_pattern),
            Delivery.raw_subtype.ilike(like_pattern),
        ]
        if is_analyst:
            search_clauses.append(Delivery.notes.ilike(like_pattern))
        numeric_candidate = cleaned_search.lstrip("#").strip()
        if numeric_candidate.isdigit():
            numeric_id = int(numeric_candidate)
            search_clauses.append(Delivery.legacy_id == numeric_id)
            search_clauses.append(Delivery.id == numeric_id)
        stmt = stmt.where(or_(*search_clauses))

    total = int(db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 0

    order_clauses = _build_delivery_order_clauses(
        sort_by=sort_by,
        sort_dir=sort_dir,
        is_analyst=is_analyst,
    )
    ordered_stmt = stmt.order_by(*order_clauses).offset((page - 1) * page_size).limit(page_size)

    deliveries = list(db.scalars(ordered_stmt).all())
    items = [
        _serialize_delivery_item(d, resolved_ref, include_internal=is_analyst) for d in deliveries
    ]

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
    is_analyst = current_user.role == UserRole.ANALYST.value
    return _serialize_delivery_detail(delivery, resolved_ref, include_internal=is_analyst)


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

    if "delivery_reference" in fields_set:
        delivery.delivery_reference = payload.delivery_reference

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
    if payload.delivery_url:
        delivery.delivery_url = payload.delivery_url
        if payload.delivery_reference is not None:
            delivery.delivery_reference = payload.delivery_reference
        target_desc = payload.delivery_url
    else:
        delivery.delivery_url = None
        delivery.delivery_reference = payload.delivery_reference
        target_desc = f"sem arquivo anexado — {payload.delivery_reference}"

    delivery.delivered_date = resolved_delivered_date
    delivery.status = DeliveryStatus.PENDING_APPROVAL.value
    delivery.final_approval_status = ApprovalStatus.PENDING.value

    event_comment = (
        f"{payload.comment} ({target_desc})"
        if payload.comment
        else f"Entregável enviado para aprovação final ({target_desc})."
    )

    db.add(
        DeliveryEvent(
            delivery_id=delivery.id,
            actor_user_id=current_user.id,
            actor_label=current_user.full_name,
            event_type=DeliveryEventType.SUBMITTED_FOR_APPROVAL.value,
            from_status=previous_status,
            to_status=DeliveryStatus.PENDING_APPROVAL.value,
            comment=event_comment,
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


def _validate_decision_comment(payload: ApprovalDecisionRequest, current_user: User) -> str | None:
    if current_user.role == UserRole.ANALYST.value and not payload.comment:
        raise ServiceError(
            status_code=400,
            user_message="Ao registrar uma decisão em nome do cliente, informe a justificativa (ex.: validado em reunião ou e-mail).",
            context={"decision": payload.decision, "actor_role": current_user.role},
        )
    if payload.decision in ("approve_with_caveats", "request_changes") and not payload.comment:
        raise ServiceError(
            status_code=400,
            user_message="É obrigatório informar um comentário ao aprovar com ressalvas ou solicitar ajustes.",
            context={"decision": payload.decision},
        )
    return payload.comment


def _resolve_decision_actor_label(current_user: User) -> str:
    if current_user.role == UserRole.ANALYST.value:
        return f"{current_user.full_name} · Registro em nome do cliente"
    return current_user.full_name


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
    comment = _validate_decision_comment(payload, current_user)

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
            actor_label=_resolve_decision_actor_label(current_user),
            event_type=event_type,
            from_status=previous_status,
            to_status=delivery.status,
            comment=event_comment,
        )
    )

    reloaded = _commit_and_reload(db, delivery.id, action="decide_planning")
    is_analyst = current_user.role == UserRole.ANALYST.value
    return _serialize_delivery_detail(reloaded, resolved_ref, include_internal=is_analyst)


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
    comment = _validate_decision_comment(payload, current_user)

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
            actor_label=_resolve_decision_actor_label(current_user),
            event_type=event_type,
            from_status=previous_status,
            to_status=delivery.status,
            comment=event_comment,
        )
    )

    reloaded = _commit_and_reload(db, delivery.id, action="decide_final")
    is_analyst = current_user.role == UserRole.ANALYST.value
    return _serialize_delivery_detail(reloaded, resolved_ref, include_internal=is_analyst)


def cancel_delivery(
    db: Session,
    delivery_id: int,
    payload: DeliveryLifecycleActionRequest,
    current_user: User,
    reference_date: date | None = None,
) -> DeliveryDetailResponse:
    _ensure_analyst_role(current_user, action="cancel_delivery")
    resolved_ref = reference_date or date.today()
    delivery = _load_delivery_or_404(db, delivery_id)

    if delivery.status in TERMINAL_STATUSES:
        raise ServiceError(
            status_code=400,
            user_message="Apenas entregas em andamento podem ser canceladas.",
            context={"delivery_id": delivery.id, "status": delivery.status},
        )

    previous_status = delivery.status
    delivery.status = DeliveryStatus.CANCELLED.value

    db.add(
        DeliveryEvent(
            delivery_id=delivery.id,
            actor_user_id=current_user.id,
            actor_label=current_user.full_name,
            event_type=DeliveryEventType.CANCELLED.value,
            from_status=previous_status,
            to_status=DeliveryStatus.CANCELLED.value,
            comment=payload.comment,
        )
    )

    reloaded = _commit_and_reload(db, delivery.id, action="cancel_delivery")
    return _serialize_delivery_detail(reloaded, resolved_ref)


def reopen_delivery(
    db: Session,
    delivery_id: int,
    payload: DeliveryLifecycleActionRequest,
    current_user: User,
    reference_date: date | None = None,
) -> DeliveryDetailResponse:
    _ensure_analyst_role(current_user, action="reopen_delivery")
    resolved_ref = reference_date or date.today()
    delivery = _load_delivery_or_404(db, delivery_id)

    if delivery.status not in TERMINAL_STATUSES:
        raise ServiceError(
            status_code=400,
            user_message="Apenas entregas aprovadas ou canceladas podem ser reabertas.",
            context={"delivery_id": delivery.id, "status": delivery.status},
        )

    previous_status = delivery.status
    requires_planning = delivery.delivery_type in (
        DeliveryType.CONTENT.value,
        DeliveryType.ANALYSIS.value,
    )
    if requires_planning and delivery.planning_approval_status not in VALID_PLANNING_APPROVED_STATES:
        target_status = DeliveryStatus.PENDING_PLANNING.value
        delivery.planning_approval_status = ApprovalStatus.PENDING.value
    else:
        target_status = DeliveryStatus.IN_PRODUCTION.value
        delivery.final_approval_status = ApprovalStatus.PENDING.value

    delivery.status = target_status

    db.add(
        DeliveryEvent(
            delivery_id=delivery.id,
            actor_user_id=current_user.id,
            actor_label=current_user.full_name,
            event_type=DeliveryEventType.STATUS_CHANGED.value,
            from_status=previous_status,
            to_status=target_status,
            comment=f"Entrega reaberta: {payload.comment}",
        )
    )

    reloaded = _commit_and_reload(db, delivery.id, action="reopen_delivery")
    return _serialize_delivery_detail(reloaded, resolved_ref)


def bulk_reassign_deliveries(
    db: Session,
    payload: BulkReassignRequest,
    current_user: User,
) -> BulkReassignResponse:
    _ensure_analyst_role(current_user, action="bulk_reassign_deliveries")
    assignee = _validate_active_assignee(db, payload.assignee_id)
    explicit_squad = (
        _validate_squad(db, payload.squad_id) if payload.squad_id is not None else None
    )

    deliveries = list(
        db.scalars(
            select(Delivery)
            .where(Delivery.id.in_(payload.delivery_ids))
            .options(selectinload(Delivery.assignee))
        ).all()
    )
    if not deliveries:
        raise ServiceError(
            status_code=404,
            user_message="Nenhuma das entregas selecionadas foi encontrada.",
            context={"delivery_ids": payload.delivery_ids},
        )

    updated_ids: list[int] = []
    events_to_add: list[DeliveryEvent] = []
    for delivery in deliveries:
        old_name = delivery.assignee.name if delivery.assignee else "Sem responsável"
        target_squad_id = (
            explicit_squad.id
            if explicit_squad is not None
            else (assignee.squad_id if assignee.squad_id is not None else delivery.squad_id)
        )
        delivery.assignee_id = assignee.id
        delivery.squad_id = target_squad_id
        delivery.quality_flags = [
            flag for flag in (delivery.quality_flags or []) if flag != "inactive_assignee_open"
        ]
        updated_ids.append(delivery.id)
        events_to_add.append(
            DeliveryEvent(
                delivery_id=delivery.id,
                actor_user_id=current_user.id,
                actor_label=current_user.full_name,
                event_type=DeliveryEventType.REASSIGNED.value,
                from_status=delivery.status,
                to_status=delivery.status,
                comment=payload.comment
                or f"Entrega redistribuída em lote de '{old_name}' para '{assignee.name}'.",
            )
        )

    db.add_all(events_to_add)
    try:
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Database commit failed during 'bulk_reassign_deliveries'", exc_info=exc)
        raise ServiceError(
            status_code=500,
            user_message="Não foi possível redistribuir as entregas selecionadas. Tente novamente.",
            context={"delivery_ids": updated_ids},
        ) from exc

    return BulkReassignResponse(
        updated_count=len(updated_ids),
        delivery_ids=updated_ids,
        assignee_name=assignee.name,
    )
