from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
import logging
from pathlib import Path
from typing import Any

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import apply_star_schema_views
from app.core.security import hash_password
from app.etl.extract import extract_raw_deliveries
from app.etl.transform import TransformResult, transform_deliveries_dataframe
from app.models.entities import (
    Assignee,
    Client,
    Delivery,
    DeliveryEvent,
    DeliveryEventType,
    ImportBatch,
    Squad,
    User,
    UserRole,
)

logger = logging.getLogger(__name__)

DEMO_DEFAULT_PASSWORD = "conversion123"

DEMO_USERS: tuple[dict[str, str | None], ...] = (
    {
        "email": "analista@conversion.com.br",
        "password": DEMO_DEFAULT_PASSWORD,
        "full_name": "Ana — Analista de Operações (Conversion)",
        "role": UserRole.ANALYST.value,
        "client_name": None,
        "assignee_name": "Ana",
    },
    {
        "email": "cliente.vertice@conversion.com.br",
        "password": DEMO_DEFAULT_PASSWORD,
        "full_name": "Portal Cliente — Grupo Vértice Saúde",
        "role": UserRole.CLIENT.value,
        "client_name": "Grupo Vértice Saúde",
        "assignee_name": None,
    },
    {
        "email": "cliente.sorriso@conversion.com.br",
        "password": DEMO_DEFAULT_PASSWORD,
        "full_name": "Portal Cliente — Clínica Sorriso",
        "role": UserRole.CLIENT.value,
        "client_name": "Clínica Sorriso",
        "assignee_name": None,
    },
    {
        "email": "cliente.technova@conversion.com.br",
        "password": DEMO_DEFAULT_PASSWORD,
        "full_name": "Portal Cliente — TechNova Software",
        "role": UserRole.CLIENT.value,
        "client_name": "TechNova Software",
        "assignee_name": None,
    },
    {
        "email": "cliente.alfa@conversion.com.br",
        "password": DEMO_DEFAULT_PASSWORD,
        "full_name": "Portal Cliente — Loja Alfa",
        "role": UserRole.CLIENT.value,
        "client_name": "Loja Alfa",
        "assignee_name": None,
    },
    {
        "email": "cliente.sabermais@conversion.com.br",
        "password": DEMO_DEFAULT_PASSWORD,
        "full_name": "Portal Cliente — Escola Saber Mais",
        "role": UserRole.CLIENT.value,
        "client_name": "Escola Saber Mais",
        "assignee_name": None,
    },
)


@dataclass(frozen=True)
class BootstrapSummary:
    skipped: bool
    raw_row_count: int
    loaded_deliveries_count: int
    clients_count: int
    squads_count: int
    assignees_count: int
    users_seeded_count: int
    events_created_count: int
    transform_result: TransformResult | None = None


def _anchor_timestamp(base_date: date, hour: int = 9, offset_days: int = 0) -> datetime:
    target_date = base_date + timedelta(days=offset_days)
    return datetime.combine(target_date, time(hour=hour, minute=0), tzinfo=UTC)


def _build_delivery_events(delivery: Delivery) -> list[DeliveryEvent]:
    req_date = delivery.requested_date
    import_comment = f"Registro importado e saneado da planilha legada (ID original #{delivery.legacy_id})."
    if delivery.quality_flags:
        import_comment += f" Flags de qualidade: {', '.join(delivery.quality_flags)}."

    events = [
        DeliveryEvent(
            delivery_id=delivery.id,
            actor_user_id=None,
            actor_label="Pipeline Pandas (Bootstrap)",
            event_type=DeliveryEventType.IMPORTED.value,
            from_status=None,
            to_status=delivery.status,
            comment=import_comment,
            created_at=_anchor_timestamp(req_date, hour=9, offset_days=0),
        )
    ]

    if delivery.notes:
        lowered = delivery.notes.lower()
        if "prazo renegociado" in lowered:
            events.append(
                DeliveryEvent(
                    delivery_id=delivery.id,
                    actor_user_id=None,
                    actor_label="Histórico da Planilha",
                    event_type=DeliveryEventType.DUE_DATE_UPDATED.value,
                    from_status=delivery.status,
                    to_status=delivery.status,
                    comment=delivery.notes,
                    created_at=_anchor_timestamp(req_date, hour=14, offset_days=2),
                )
            )
        elif any(token in lowered for token in ("reaberto", "voltou p/ ajuste", "reprovou a 1a versão")):
            events.append(
                DeliveryEvent(
                    delivery_id=delivery.id,
                    actor_user_id=None,
                    actor_label="Histórico da Planilha",
                    event_type=DeliveryEventType.FINAL_CHANGES_REQUESTED.value,
                    from_status="pending_approval",
                    to_status=delivery.status,
                    comment=delivery.notes,
                    created_at=_anchor_timestamp(req_date, hour=15, offset_days=3),
                )
            )
        elif "cancel" in lowered:
            events.append(
                DeliveryEvent(
                    delivery_id=delivery.id,
                    actor_user_id=None,
                    actor_label="Histórico da Planilha",
                    event_type=DeliveryEventType.CANCELLED.value,
                    from_status="in_production",
                    to_status=delivery.status,
                    comment=delivery.notes,
                    created_at=_anchor_timestamp(req_date, hour=16, offset_days=2),
                )
            )

    return events


def _seed_demo_users(
    session: Session,
    clients_by_name: dict[str, Client],
    assignees_by_name: dict[str, Assignee],
) -> int:
    existing_emails = set(session.scalars(select(User.email)).all())
    password_hashes: dict[str, str] = {}
    created_count = 0

    for spec in DEMO_USERS:
        email = str(spec["email"])
        if email in existing_emails:
            continue

        role = str(spec["role"])
        client_name = spec["client_name"]
        client_id: int | None = None
        if role == UserRole.CLIENT.value:
            client_obj = clients_by_name.get(str(client_name))
            if client_obj is None:
                continue
            client_id = client_obj.id

        assignee_name = spec["assignee_name"]
        assignee_obj = assignees_by_name.get(str(assignee_name)) if assignee_name else None

        plain_pwd = str(spec["password"])
        if plain_pwd not in password_hashes:
            password_hashes[plain_pwd] = hash_password(plain_pwd)

        session.add(
            User(
                email=email,
                password_hash=password_hashes[plain_pwd],
                full_name=str(spec["full_name"]),
                role=role,
                client_id=client_id,
                assignee_id=assignee_obj.id if assignee_obj else None,
                is_active=True,
            )
        )
        created_count += 1

    session.flush()
    return created_count


def bootstrap_database(
    session: Session,
    xlsx_path: Path | str | None = None,
    force: bool = False,
) -> BootstrapSummary:
    if not isinstance(session, Session):
        raise ValueError("Invalid session: expected an active SQLAlchemy Session.")

    resolved_xlsx = Path(xlsx_path).expanduser().resolve() if xlsx_path else settings.excel_source_path
    existing_deliveries = int(session.scalar(select(func.count()).select_from(Delivery)) or 0)

    if existing_deliveries > 0 and not force:
        clients_map = {c.name: c for c in session.scalars(select(Client)).all()}
        assignees_map = {a.name: a for a in session.scalars(select(Assignee)).all()}
        seeded_users = _seed_demo_users(session, clients_map, assignees_map)
        apply_star_schema_views(bind=session.connection())
        session.commit()
        return BootstrapSummary(
            skipped=True,
            raw_row_count=0,
            loaded_deliveries_count=existing_deliveries,
            clients_count=len(clients_map),
            squads_count=int(session.scalar(select(func.count()).select_from(Squad)) or 0),
            assignees_count=len(assignees_map),
            users_seeded_count=seeded_users,
            events_created_count=0,
            transform_result=None,
        )

    try:
        if existing_deliveries > 0 and force:
            session.execute(
                text(
                    "TRUNCATE TABLE delivery_events, deliveries, import_batches, "
                    "users, assignees, clients, squads RESTART IDENTITY CASCADE"
                )
            )
            session.flush()

        raw_df = extract_raw_deliveries(resolved_xlsx)
        transform_result = transform_deliveries_dataframe(
            raw_df,
            reference_date=settings.default_reference_date,
        )

        squads_by_name: dict[str, Squad] = {}
        for _, row in transform_result.squads_df.iterrows():
            squad = Squad(name=str(row["name"]))
            session.add(squad)
            squads_by_name[squad.name] = squad
        session.flush()

        assignees_by_name: dict[str, Assignee] = {}
        for _, row in transform_result.assignees_df.iterrows():
            default_squad = row["default_squad_name"]
            squad_obj = squads_by_name.get(str(default_squad)) if default_squad else None
            assignee = Assignee(
                name=str(row["name"]),
                squad_id=squad_obj.id if squad_obj else None,
                is_active=bool(row["is_active"]),
            )
            session.add(assignee)
            assignees_by_name[assignee.name] = assignee
        session.flush()

        clients_by_name: dict[str, Client] = {}
        for _, row in transform_result.clients_df.iterrows():
            raw_due_day = row["contract_due_day"]
            due_day = int(raw_due_day) if raw_due_day is not None and not _is_nan(raw_due_day) else None
            client = Client(
                name=str(row["name"]),
                slug=str(row["slug"]),
                contract_due_day=due_day,
                requires_legal_review=bool(row["requires_legal_review"]),
                requires_po_review=bool(row["requires_po_review"]),
            )
            session.add(client)
            clients_by_name[client.name] = client
        session.flush()

        batch = ImportBatch(
            source_file=resolved_xlsx.name,
            raw_row_count=int(transform_result.diagnostics_summary["raw_row_count"]),
            deduplicated_row_count=int(transform_result.diagnostics_summary["deduplicated_row_count"]),
            anomalies_summary=transform_result.diagnostics_summary,
        )
        session.add(batch)
        session.flush()

        deliveries_created: list[Delivery] = []
        for _, row in transform_result.deliveries_df.iterrows():
            client_obj = clients_by_name[str(row["client_name"])]
            squad_name = row["squad_name"]
            squad_obj = squads_by_name.get(str(squad_name)) if squad_name and not _is_nan(squad_name) else None
            assignee_name = row["assignee_name"]
            assignee_obj = (
                assignees_by_name.get(str(assignee_name))
                if assignee_name and not _is_nan(assignee_name)
                else None
            )
            raw_rev = row["revision_count"]
            rev_count = None if raw_rev is None or _is_nan(raw_rev) else int(raw_rev)

            delivery = Delivery(
                legacy_id=int(row["legacy_id"]),
                import_batch_id=batch.id,
                client_id=client_obj.id,
                squad_id=squad_obj.id if squad_obj else None,
                assignee_id=assignee_obj.id if assignee_obj else None,
                delivery_type=str(row["delivery_type"]),
                raw_subtype=_opt_str(row["raw_subtype"]),
                title=str(row["title"]),
                requested_date=row["requested_date"],
                due_date=row["due_date"] if not _is_nan(row["due_date"]) else None,
                delivered_date=row["delivered_date"] if not _is_nan(row["delivered_date"]) else None,
                status=str(row["status"]),
                planning_approval_status=str(row["planning_approval_status"]),
                final_approval_status=str(row["final_approval_status"]),
                revision_count=rev_count,
                delivery_url=_opt_str(row["delivery_url"]),
                delivery_reference=_opt_str(row["delivery_reference"]),
                notes=_opt_str(row["notes"]),
                quality_flags=list(row["quality_flags"]),
            )
            session.add(delivery)
            deliveries_created.append(delivery)
        session.flush()

        all_events: list[DeliveryEvent] = []
        for delivery in deliveries_created:
            all_events.extend(_build_delivery_events(delivery))
        session.add_all(all_events)
        session.flush()

        users_seeded = _seed_demo_users(session, clients_by_name, assignees_by_name)
        apply_star_schema_views(bind=session.connection())
        session.commit()

        return BootstrapSummary(
            skipped=False,
            raw_row_count=batch.raw_row_count,
            loaded_deliveries_count=len(deliveries_created),
            clients_count=len(clients_by_name),
            squads_count=len(squads_by_name),
            assignees_count=len(assignees_by_name),
            users_seeded_count=users_seeded,
            events_created_count=len(all_events),
            transform_result=transform_result,
        )
    except Exception as exc:
        session.rollback()
        logger.error("Database bootstrap failed for source '%s'", resolved_xlsx, exc_info=exc)
        raise


def _is_nan(value: Any) -> bool:
    if value is None:
        return True
    try:
        return bool(value != value)
    except Exception:
        return False


def _opt_str(value: Any) -> str | None:
    if _is_nan(value):
        return None
    text_val = str(value).strip()
    return text_val if text_val else None
