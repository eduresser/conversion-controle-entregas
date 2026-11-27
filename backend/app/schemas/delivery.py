from __future__ import annotations

from datetime import date, datetime
from typing import Literal
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

DeliveryTypeLiteral = Literal["report", "analysis", "content"]
DeliveryStatusLiteral = Literal[
    "pending_planning",
    "in_production",
    "pending_approval",
    "changes_requested",
    "approved",
    "cancelled",
]
ApprovalDecisionLiteral = Literal["approve", "approve_with_caveats", "request_changes"]
ChangesScopeLiteral = Literal["planning", "final"]
DeliverySortByLiteral = Literal[
    "priority",
    "due_date",
    "requested_date",
    "delivered_date",
    "client",
    "status",
    "revisions",
    "id",
    "title",
    "type",
    "owner",
]
DashboardClientSortByLiteral = Literal[
    "default",
    "client_name",
    "open_deliveries",
    "currently_overdue",
    "awaiting_client_action",
    "on_time_rate_pct",
]
SortDirectionLiteral = Literal["asc", "desc"]


def validate_http_url(raw_url: str) -> str:
    cleaned = raw_url.strip()
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("Invalid delivery_url: expected a valid http:// or https:// URL.")
    return cleaned


class ClientOption(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str
    contract_due_day: int | None = None
    requires_legal_review: bool = False
    requires_po_review: bool = False


class SquadOption(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str


class AssigneeOption(BaseModel):
    id: int
    name: str
    squad_id: int | None = None
    squad_name: str | None = None
    is_active: bool


class DeliveryTypeOption(BaseModel):
    key: str
    label_pt: str
    requires_planning_approval: bool


class StatusOption(BaseModel):
    key: str
    label_pt: str
    is_terminal: bool
    funnel_order: int


class MetadataResponse(BaseModel):
    clients: list[ClientOption]
    squads: list[SquadOption]
    assignees: list[AssigneeOption]
    delivery_types: list[DeliveryTypeOption]
    statuses: list[StatusOption]
    cutoff_reference_date: date


class SquadBreakdownItem(BaseModel):
    squad_name: str
    total_deliveries: int
    open_deliveries: int
    currently_overdue: int
    delivered_late_historical: int
    needs_reassignment: int


class DeliveryTypeBreakdownItem(BaseModel):
    delivery_type: str
    label_pt: str
    total_deliveries: int
    open_deliveries: int
    currently_overdue: int
    delivered_late_historical: int


class StatusBreakdownItem(BaseModel):
    status: str
    label_pt: str
    is_terminal: bool
    funnel_order: int
    count: int


class MonthlyTrendItem(BaseModel):
    year_month: str
    requested_count: int
    approved_count: int
    on_time_approved_count: int
    late_approved_count: int


class ClientSummaryItem(BaseModel):
    client_id: int
    client_name: str
    total_deliveries: int
    open_deliveries: int
    currently_overdue: int
    awaiting_client_action: int
    on_time_rate_pct: float | None = None


class PaginatedClientSummariesResponse(BaseModel):
    page: int
    page_size: int
    total: int
    total_pages: int
    reference_date: date
    items: list[ClientSummaryItem]


class ImportBatchSummary(BaseModel):
    id: int
    source_file: str
    raw_row_count: int
    deduplicated_row_count: int
    imported_at: datetime
    anomalies_summary: dict[str, int] = Field(default_factory=dict)


class DashboardSummaryResponse(BaseModel):
    reference_date: date
    scoped_client_id: int | None = None
    total_deliveries: int
    open_deliveries: int
    currently_overdue: int
    on_track_open: int
    awaiting_client_action: int
    needs_reassignment: int
    analyst_action_count: int = 0
    delivered_late_historical: int
    approved_total: int
    cancelled_total: int
    avg_lead_time_days: float | None = None
    on_time_rate_pct: float | None = None
    avg_revisions: float | None = None
    quality_anomalies_count: int = 0
    by_squad: list[SquadBreakdownItem]
    by_delivery_type: list[DeliveryTypeBreakdownItem]
    by_status: list[StatusBreakdownItem]
    monthly_trend: list[MonthlyTrendItem] = Field(default_factory=list)
    top_clients: list[ClientSummaryItem] = Field(default_factory=list)
    import_batch: ImportBatchSummary | None = None


class DeliveryEventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    delivery_id: int
    actor_user_id: int | None = None
    actor_label: str
    event_type: str
    from_status: str | None = None
    to_status: str | None = None
    comment: str | None = None
    created_at: datetime


class DeliveryItemResponse(BaseModel):
    id: int
    legacy_id: int | None = None
    client_id: int
    client_name: str
    squad_id: int | None = None
    squad_name: str | None = None
    assignee_id: int | None = None
    assignee_name: str | None = None
    assignee_is_active: bool | None = None
    delivery_type: str
    raw_subtype: str | None = None
    title: str
    requested_date: date
    due_date: date | None = None
    delivered_date: date | None = None
    status: str
    planning_approval_status: str
    final_approval_status: str
    revision_count: int | None = None
    delivery_url: str | None = None
    delivery_reference: str | None = None
    notes: str | None = None
    quality_flags: list[str]
    is_currently_overdue: bool
    is_delivered_late: bool
    days_overdue: int
    historical_delay_days: int = 0
    needs_reassignment: bool
    created_at: datetime
    updated_at: datetime


class DeliveryDetailResponse(DeliveryItemResponse):
    events: list[DeliveryEventResponse]


class PaginatedDeliveriesResponse(BaseModel):
    page: int
    page_size: int
    total: int
    total_pages: int
    reference_date: date
    items: list[DeliveryItemResponse]


class DeliveryCreateRequest(BaseModel):
    client_id: int = Field(..., gt=0)
    squad_id: int | None = Field(default=None, gt=0)
    assignee_id: int | None = Field(default=None, gt=0)
    delivery_type: DeliveryTypeLiteral
    raw_subtype: str | None = Field(default=None, max_length=100)
    title: str = Field(..., min_length=2, max_length=300)
    requested_date: date = Field(default_factory=date.today)
    due_date: date
    delivery_url: str | None = Field(default=None, max_length=1024)
    notes: str | None = None

    @field_validator("title")
    @classmethod
    def _clean_title(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Invalid title: expected at least 2 non-space characters.")
        return cleaned

    @field_validator("raw_subtype", "notes")
    @classmethod
    def _clean_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned if cleaned else None

    @field_validator("delivery_url")
    @classmethod
    def _clean_optional_url(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return validate_http_url(value)

    @model_validator(mode="after")
    def _validate_dates(self) -> DeliveryCreateRequest:
        if self.due_date < self.requested_date:
            raise ValueError("Invalid due_date: expected due_date on or after requested_date.")
        return self


class DeliveryUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=300)
    due_date: date | None = None
    squad_id: int | None = Field(default=None, gt=0)
    assignee_id: int | None = Field(default=None, gt=0)
    status: DeliveryStatusLiteral | None = None
    delivery_url: str | None = Field(default=None, max_length=1024)
    delivery_reference: str | None = Field(default=None, max_length=500)
    notes: str | None = None
    comment: str | None = None

    @field_validator("title")
    @classmethod
    def _clean_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Invalid title: expected at least 2 non-space characters.")
        return cleaned

    @field_validator("delivery_reference", "notes", "comment")
    @classmethod
    def _clean_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned if cleaned else None

    @field_validator("delivery_url")
    @classmethod
    def _clean_optional_url(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return validate_http_url(value)


class DeliveryReassignRequest(BaseModel):
    assignee_id: int = Field(..., gt=0)
    squad_id: int | None = Field(default=None, gt=0)
    comment: str | None = None

    @field_validator("comment")
    @classmethod
    def _clean_comment(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned if cleaned else None


class BulkReassignRequest(BaseModel):
    delivery_ids: list[int] = Field(..., min_length=1, max_length=200)
    assignee_id: int = Field(..., gt=0)
    squad_id: int | None = Field(default=None, gt=0)
    comment: str | None = None

    @field_validator("delivery_ids")
    @classmethod
    def _validate_ids(cls, value: list[int]) -> list[int]:
        deduped = list(dict.fromkeys(value))
        if any(item <= 0 for item in deduped):
            raise ValueError("Invalid delivery_ids: expected positive integer IDs.")
        return deduped

    @field_validator("comment")
    @classmethod
    def _clean_comment(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned if cleaned else None


class BulkReassignResponse(BaseModel):
    updated_count: int
    delivery_ids: list[int]
    assignee_name: str


class DeliverySubmitRequest(BaseModel):
    delivery_url: str | None = Field(default=None, max_length=1024)
    delivery_reference: str | None = Field(default=None, max_length=500)
    delivered_date: date | None = None
    comment: str | None = None

    @field_validator("delivery_url")
    @classmethod
    def _validate_url(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return validate_http_url(value)

    @field_validator("delivery_reference", "comment")
    @classmethod
    def _clean_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned if cleaned else None

    @model_validator(mode="after")
    def _ensure_url_or_reference(self) -> DeliverySubmitRequest:
        if not self.delivery_url and not self.delivery_reference:
            raise ValueError(
                "Informe a URL do arquivo entregue ou descreva onde/como a entrega sem arquivo foi realizada."
            )
        return self


class DeliveryLifecycleActionRequest(BaseModel):
    comment: str = Field(..., min_length=3, max_length=1000)

    @field_validator("comment")
    @classmethod
    def _validate_reason(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise ValueError("Informe uma justificativa com pelo menos 3 caracteres.")
        return cleaned


class ResubmitPlanningRequest(BaseModel):
    due_date: date | None = None
    comment: str | None = None

    @field_validator("comment")
    @classmethod
    def _clean_comment(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned if cleaned else None


class ApprovalDecisionRequest(BaseModel):
    decision: ApprovalDecisionLiteral
    comment: str | None = None

    @field_validator("comment")
    @classmethod
    def _clean_comment(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned if cleaned else None
