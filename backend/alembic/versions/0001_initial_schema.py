from __future__ import annotations

from pathlib import Path
from typing import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JSON_COL = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    op.create_table(
        "clients",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("slug", sa.String(length=150), nullable=False),
        sa.Column("contract_due_day", sa.Integer(), nullable=True),
        sa.Column("requires_legal_review", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("requires_po_review", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "contract_due_day IS NULL OR (contract_due_day >= 1 AND contract_due_day <= 31)",
            name="ck_clients_contract_due_day_range",
        ),
    )
    op.create_index("ix_clients_name", "clients", ["name"], unique=True)
    op.create_index("ix_clients_slug", "clients", ["slug"], unique=True)

    op.create_table(
        "squads",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_squads_name", "squads", ["name"], unique=True)

    op.create_table(
        "assignees",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("squad_id", sa.Integer(), sa.ForeignKey("squads.id", ondelete="SET NULL"), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_assignees_name", "assignees", ["name"], unique=True)
    op.create_index("ix_assignees_squad_id", "assignees", ["squad_id"], unique=False)

    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("full_name", sa.String(length=150), nullable=False),
        sa.Column("role", sa.String(length=32), nullable=False),
        sa.Column("client_id", sa.Integer(), sa.ForeignKey("clients.id", ondelete="CASCADE"), nullable=True),
        sa.Column("assignee_id", sa.Integer(), sa.ForeignKey("assignees.id", ondelete="SET NULL"), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("role IN ('analyst', 'client')", name="ck_users_role_valid"),
        sa.CheckConstraint(
            "(role <> 'client') OR (client_id IS NOT NULL)",
            name="ck_users_client_role_requires_client_id",
        ),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)
    op.create_index("ix_users_role", "users", ["role"], unique=False)
    op.create_index("ix_users_client_id", "users", ["client_id"], unique=False)
    op.create_index("ix_users_assignee_id", "users", ["assignee_id"], unique=False)

    op.create_table(
        "import_batches",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
        sa.Column("source_file", sa.String(length=255), nullable=False),
        sa.Column("raw_row_count", sa.Integer(), nullable=False),
        sa.Column("deduplicated_row_count", sa.Integer(), nullable=False),
        sa.Column(
            "anomalies_summary",
            JSON_COL,
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("imported_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("raw_row_count >= 0", name="ck_import_batches_raw_row_count_non_negative"),
        sa.CheckConstraint(
            "deduplicated_row_count >= 0",
            name="ck_import_batches_dedup_row_count_non_negative",
        ),
    )

    op.create_table(
        "deliveries",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
        sa.Column("legacy_id", sa.Integer(), nullable=True),
        sa.Column(
            "import_batch_id",
            sa.Integer(),
            sa.ForeignKey("import_batches.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("client_id", sa.Integer(), sa.ForeignKey("clients.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("squad_id", sa.Integer(), sa.ForeignKey("squads.id", ondelete="SET NULL"), nullable=True),
        sa.Column("assignee_id", sa.Integer(), sa.ForeignKey("assignees.id", ondelete="SET NULL"), nullable=True),
        sa.Column("delivery_type", sa.String(length=32), nullable=False),
        sa.Column("raw_subtype", sa.String(length=100), nullable=True),
        sa.Column("title", sa.String(length=300), nullable=False),
        sa.Column("requested_date", sa.Date(), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("delivered_date", sa.Date(), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("planning_approval_status", sa.String(length=32), nullable=False),
        sa.Column("final_approval_status", sa.String(length=32), nullable=False),
        sa.Column("revision_count", sa.Integer(), nullable=True),
        sa.Column("delivery_url", sa.String(length=1024), nullable=True),
        sa.Column("delivery_reference", sa.String(length=500), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "quality_flags",
            JSON_COL,
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "delivery_type IN ('report', 'analysis', 'content')",
            name="ck_deliveries_delivery_type_valid",
        ),
        sa.CheckConstraint(
            "status IN ('pending_planning', 'in_production', 'pending_approval', 'changes_requested', 'approved', 'cancelled')",
            name="ck_deliveries_status_valid",
        ),
        sa.CheckConstraint(
            "planning_approval_status IN ('not_applicable', 'pending', 'approved', 'approved_with_caveats', 'rejected')",
            name="ck_deliveries_planning_approval_valid",
        ),
        sa.CheckConstraint(
            "final_approval_status IN ('not_applicable', 'pending', 'approved', 'approved_with_caveats', 'rejected')",
            name="ck_deliveries_final_approval_valid",
        ),
        sa.CheckConstraint(
            "revision_count IS NULL OR revision_count >= 0",
            name="ck_deliveries_revision_count_non_negative",
        ),
    )
    op.create_index("ix_deliveries_legacy_id", "deliveries", ["legacy_id"], unique=True)
    op.create_index("ix_deliveries_import_batch_id", "deliveries", ["import_batch_id"], unique=False)
    op.create_index("ix_deliveries_client_id", "deliveries", ["client_id"], unique=False)
    op.create_index("ix_deliveries_squad_id", "deliveries", ["squad_id"], unique=False)
    op.create_index("ix_deliveries_assignee_id", "deliveries", ["assignee_id"], unique=False)
    op.create_index("ix_deliveries_delivery_type", "deliveries", ["delivery_type"], unique=False)
    op.create_index("ix_deliveries_requested_date", "deliveries", ["requested_date"], unique=False)
    op.create_index("ix_deliveries_due_date", "deliveries", ["due_date"], unique=False)
    op.create_index("ix_deliveries_delivered_date", "deliveries", ["delivered_date"], unique=False)
    op.create_index("ix_deliveries_status", "deliveries", ["status"], unique=False)
    op.create_index("ix_deliveries_client_status", "deliveries", ["client_id", "status"], unique=False)
    op.create_index("ix_deliveries_status_due_date", "deliveries", ["status", "due_date"], unique=False)

    op.create_table(
        "delivery_events",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
        sa.Column(
            "delivery_id",
            sa.Integer(),
            sa.ForeignKey("deliveries.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("actor_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("actor_label", sa.String(length=150), nullable=False),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("from_status", sa.String(length=32), nullable=True),
        sa.Column("to_status", sa.String(length=32), nullable=True),
        sa.Column("comment", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("length(trim(event_type)) > 0", name="ck_delivery_events_event_type_not_empty"),
    )
    op.create_index("ix_delivery_events_delivery_id", "delivery_events", ["delivery_id"], unique=False)
    op.create_index("ix_delivery_events_actor_user_id", "delivery_events", ["actor_user_id"], unique=False)
    op.create_index("ix_delivery_events_event_type", "delivery_events", ["event_type"], unique=False)
    op.create_index("ix_delivery_events_created_at", "delivery_events", ["created_at"], unique=False)

    star_schema_sql_path = Path(__file__).resolve().parents[3] / "sql" / "star_schema_views.sql"
    sql_script = star_schema_sql_path.read_text(encoding="utf-8")
    op.get_bind().exec_driver_sql(sql_script)


def downgrade() -> None:
    bind = op.get_bind()
    bind.exec_driver_sql(
        """
        DROP VIEW IF EXISTS fact_deliveries;
        DROP VIEW IF EXISTS dim_date;
        DROP VIEW IF EXISTS dim_status;
        DROP VIEW IF EXISTS dim_delivery_type;
        DROP VIEW IF EXISTS dim_assignee;
        DROP VIEW IF EXISTS dim_client;
        """
    )

    op.drop_table("delivery_events")
    op.drop_table("deliveries")
    op.drop_table("import_batches")
    op.drop_table("users")
    op.drop_table("assignees")
    op.drop_table("squads")
    op.drop_table("clients")
