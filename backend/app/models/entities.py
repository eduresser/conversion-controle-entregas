from __future__ import annotations

from datetime import UTC, date, datetime
from enum import Enum
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

JSON_VARIANT = JSON().with_variant(JSONB(astext_type=Text()), "postgresql")


def _utc_now() -> datetime:
    return datetime.now(UTC)


class UserRole(str, Enum):
    ANALYST = "analyst"
    CLIENT = "client"


class DeliveryType(str, Enum):
    REPORT = "report"
    ANALYSIS = "analysis"
    CONTENT = "content"


class DeliveryStatus(str, Enum):
    PENDING_PLANNING = "pending_planning"
    IN_PRODUCTION = "in_production"
    PENDING_APPROVAL = "pending_approval"
    CHANGES_REQUESTED = "changes_requested"
    APPROVED = "approved"
    CANCELLED = "cancelled"


class ApprovalStatus(str, Enum):
    NOT_APPLICABLE = "not_applicable"
    PENDING = "pending"
    APPROVED = "approved"
    APPROVED_WITH_CAVEATS = "approved_with_caveats"
    REJECTED = "rejected"


class DeliveryEventType(str, Enum):
    IMPORTED = "imported"
    CREATED = "created"
    STATUS_CHANGED = "status_changed"
    PLANNING_APPROVED = "planning_approved"
    PLANNING_CHANGES_REQUESTED = "planning_changes_requested"
    SUBMITTED_FOR_APPROVAL = "submitted_for_approval"
    FINAL_APPROVED = "final_approved"
    FINAL_CHANGES_REQUESTED = "final_changes_requested"
    REASSIGNED = "reassigned"
    DUE_DATE_UPDATED = "due_date_updated"
    CANCELLED = "cancelled"


class Client(Base):
    __tablename__ = "clients"
    __table_args__ = (
        CheckConstraint(
            "contract_due_day IS NULL OR (contract_due_day >= 1 AND contract_due_day <= 31)",
            name="ck_clients_contract_due_day_range",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(150), unique=True, nullable=False, index=True)
    slug: Mapped[str] = mapped_column(String(150), unique=True, nullable=False, index=True)
    contract_due_day: Mapped[int | None] = mapped_column(Integer, nullable=True)
    requires_legal_review: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    requires_po_review: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        server_default=func.now(),
    )

    deliveries: Mapped[list[Delivery]] = relationship("Delivery", back_populates="client")
    users: Mapped[list[User]] = relationship("User", back_populates="client")


class Squad(Base):
    __tablename__ = "squads"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        server_default=func.now(),
    )

    assignees: Mapped[list[Assignee]] = relationship("Assignee", back_populates="squad")
    deliveries: Mapped[list[Delivery]] = relationship("Delivery", back_populates="squad")


class Assignee(Base):
    __tablename__ = "assignees"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False, index=True)
    squad_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("squads.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        server_default=func.now(),
    )

    squad: Mapped[Squad | None] = relationship("Squad", back_populates="assignees")
    deliveries: Mapped[list[Delivery]] = relationship("Delivery", back_populates="assignee")
    users: Mapped[list[User]] = relationship("User", back_populates="assignee")


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('analyst', 'client')", name="ck_users_role_valid"),
        CheckConstraint(
            "(role <> 'client') OR (client_id IS NOT NULL)",
            name="ck_users_client_role_requires_client_id",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    client_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("clients.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    assignee_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("assignees.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        server_default=func.now(),
    )

    client: Mapped[Client | None] = relationship("Client", back_populates="users")
    assignee: Mapped[Assignee | None] = relationship("Assignee", back_populates="users")
    events: Mapped[list[DeliveryEvent]] = relationship("DeliveryEvent", back_populates="actor_user")


class ImportBatch(Base):
    __tablename__ = "import_batches"
    __table_args__ = (
        CheckConstraint("raw_row_count >= 0", name="ck_import_batches_raw_row_count_non_negative"),
        CheckConstraint(
            "deduplicated_row_count >= 0",
            name="ck_import_batches_dedup_row_count_non_negative",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    source_file: Mapped[str] = mapped_column(String(255), nullable=False)
    raw_row_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    deduplicated_row_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    anomalies_summary: Mapped[dict[str, Any]] = mapped_column(
        JSON_VARIANT,
        nullable=False,
        default=dict,
    )
    imported_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        server_default=func.now(),
    )

    deliveries: Mapped[list[Delivery]] = relationship("Delivery", back_populates="import_batch")


class Delivery(Base):
    __tablename__ = "deliveries"
    __table_args__ = (
        CheckConstraint(
            "delivery_type IN ('report', 'analysis', 'content')",
            name="ck_deliveries_delivery_type_valid",
        ),
        CheckConstraint(
            "status IN ('pending_planning', 'in_production', 'pending_approval', 'changes_requested', 'approved', 'cancelled')",
            name="ck_deliveries_status_valid",
        ),
        CheckConstraint(
            "planning_approval_status IN ('not_applicable', 'pending', 'approved', 'approved_with_caveats', 'rejected')",
            name="ck_deliveries_planning_approval_valid",
        ),
        CheckConstraint(
            "final_approval_status IN ('not_applicable', 'pending', 'approved', 'approved_with_caveats', 'rejected')",
            name="ck_deliveries_final_approval_valid",
        ),
        CheckConstraint(
            "revision_count IS NULL OR revision_count >= 0",
            name="ck_deliveries_revision_count_non_negative",
        ),
        Index("ix_deliveries_client_status", "client_id", "status"),
        Index("ix_deliveries_status_due_date", "status", "due_date"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    legacy_id: Mapped[int | None] = mapped_column(Integer, unique=True, nullable=True, index=True)
    import_batch_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("import_batches.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    client_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("clients.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    squad_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("squads.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    assignee_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("assignees.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    delivery_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    raw_subtype: Mapped[str | None] = mapped_column(String(100), nullable=True)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    requested_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)
    delivered_date: Mapped[date | None] = mapped_column(Date, nullable=True, index=True)
    status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default=DeliveryStatus.IN_PRODUCTION.value,
        index=True,
    )
    planning_approval_status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default=ApprovalStatus.PENDING.value,
    )
    final_approval_status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default=ApprovalStatus.PENDING.value,
    )
    revision_count: Mapped[int | None] = mapped_column(Integer, nullable=True, default=0)
    delivery_url: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    delivery_reference: Mapped[str | None] = mapped_column(String(500), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    quality_flags: Mapped[list[str]] = mapped_column(
        JSON_VARIANT,
        nullable=False,
        default=list,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        onupdate=_utc_now,
        server_default=func.now(),
    )

    client: Mapped[Client] = relationship("Client", back_populates="deliveries")
    squad: Mapped[Squad | None] = relationship("Squad", back_populates="deliveries")
    assignee: Mapped[Assignee | None] = relationship("Assignee", back_populates="deliveries")
    import_batch: Mapped[ImportBatch | None] = relationship("ImportBatch", back_populates="deliveries")
    events: Mapped[list[DeliveryEvent]] = relationship(
        "DeliveryEvent",
        back_populates="delivery",
        cascade="all, delete-orphan",
        order_by="DeliveryEvent.created_at.asc(), DeliveryEvent.id.asc()",
    )


class DeliveryEvent(Base):
    __tablename__ = "delivery_events"
    __table_args__ = (
        CheckConstraint("length(trim(event_type)) > 0", name="ck_delivery_events_event_type_not_empty"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    delivery_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("deliveries.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    actor_user_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    actor_label: Mapped[str] = mapped_column(String(150), nullable=False)
    event_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    from_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    to_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=_utc_now,
        server_default=func.now(),
        index=True,
    )

    delivery: Mapped[Delivery] = relationship("Delivery", back_populates="events")
    actor_user: Mapped[User | None] = relationship("User", back_populates="events")
