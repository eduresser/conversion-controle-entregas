export type UserRole = "analyst" | "client";

export type DeliveryType = "report" | "analysis" | "content";

export type DeliveryStatus =
  | "pending_planning"
  | "in_production"
  | "pending_approval"
  | "changes_requested"
  | "approved"
  | "cancelled";

export type ApprovalStatus =
  | "not_applicable"
  | "pending"
  | "approved"
  | "approved_with_caveats"
  | "rejected";

export type ApprovalDecision = "approve" | "approve_with_caveats" | "request_changes";

export type WorkspaceView = "deliveries" | "inbox" | "insights";

export type DeliveriesLayoutMode = "table" | "board";

export type QuickFilterKey =
  | "all"
  | "open"
  | "overdue"
  | "on_track"
  | "delivered_late"
  | "delivered_on_time"
  | "awaiting_client"
  | "needs_reassignment"
  | "has_quality_flags";

export type InboxSectionKey =
  | "orphans"
  | "planning_changes"
  | "production"
  | "final_changes"
  | "planning"
  | "final"
  | "all";

export type DeliverySortBy =
  | "priority"
  | "due_date"
  | "requested_date"
  | "delivered_date"
  | "client"
  | "status"
  | "revisions"
  | "id"
  | "title"
  | "type"
  | "owner";

export type DashboardClientSortBy =
  | "default"
  | "client_name"
  | "open_deliveries"
  | "currently_overdue"
  | "awaiting_client_action"
  | "on_time_rate_pct";

export type SortDirection = "asc" | "desc";

export type TableColumnKey =
  | "client"
  | "type"
  | "owner"
  | "requested_date"
  | "due_date"
  | "status"
  | "revisions";

export type ReferenceMode = "cutoff" | "today" | "custom";

export interface LoginRequest {
  email: string;
  password: string;
}

export interface UserProfile {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  client_id: number | null;
  client_name: string | null;
  assignee_id: number | null;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
}

export interface DemoUserItem {
  email: string;
  full_name: string;
  role: UserRole;
  client_name: string | null;
  password_hint: string;
}

export interface ClientOption {
  id: number;
  name: string;
  slug: string;
  contract_due_day: number | null;
  requires_legal_review: boolean;
  requires_po_review: boolean;
}

export interface SquadOption {
  id: number;
  name: string;
}

export interface AssigneeOption {
  id: number;
  name: string;
  squad_id: number | null;
  squad_name: string | null;
  is_active: boolean;
}

export interface DeliveryTypeOption {
  key: string;
  label_pt: string;
  requires_planning_approval: boolean;
}

export interface StatusOption {
  key: string;
  label_pt: string;
  is_terminal: boolean;
  funnel_order: number;
}

export interface MetadataResponse {
  clients: ClientOption[];
  squads: SquadOption[];
  assignees: AssigneeOption[];
  delivery_types: DeliveryTypeOption[];
  statuses: StatusOption[];
  cutoff_reference_date: string;
}

export interface SquadBreakdownItem {
  squad_name: string;
  total_deliveries: number;
  open_deliveries: number;
  currently_overdue: number;
  delivered_late_historical: number;
  needs_reassignment: number;
}

export interface DeliveryTypeBreakdownItem {
  delivery_type: string;
  label_pt: string;
  total_deliveries: number;
  open_deliveries: number;
  currently_overdue: number;
  delivered_late_historical: number;
}

export interface StatusBreakdownItem {
  status: string;
  label_pt: string;
  is_terminal: boolean;
  funnel_order: number;
  count: number;
}

export interface MonthlyTrendItem {
  year_month: string;
  requested_count: number;
  approved_count: number;
  on_time_approved_count: number;
  late_approved_count: number;
}

export interface ClientSummaryItem {
  client_id: number;
  client_name: string;
  total_deliveries: number;
  open_deliveries: number;
  currently_overdue: number;
  awaiting_client_action: number;
  on_time_rate_pct: number | null;
}

export interface ImportBatchSummary {
  id: number;
  source_file: string;
  raw_row_count: number;
  deduplicated_row_count: number;
  imported_at: string;
  anomalies_summary: Record<string, number>;
}

export interface DashboardSummaryResponse {
  reference_date: string;
  scoped_client_id: number | null;
  total_deliveries: number;
  open_deliveries: number;
  currently_overdue: number;
  on_track_open: number;
  awaiting_client_action: number;
  needs_reassignment: number;
  analyst_action_count: number;
  delivered_late_historical: number;
  approved_total: number;
  cancelled_total: number;
  avg_lead_time_days: number | null;
  on_time_rate_pct: number | null;
  avg_revisions: number | null;
  quality_anomalies_count: number;
  by_squad: SquadBreakdownItem[];
  by_delivery_type: DeliveryTypeBreakdownItem[];
  by_status: StatusBreakdownItem[];
  monthly_trend: MonthlyTrendItem[];
  top_clients: ClientSummaryItem[];
  import_batch: ImportBatchSummary | null;
}

export interface DashboardSummaryQuery {
  reference_date?: string;
  client_id?: number | null;
  client_ids?: string;
  squad_id?: number | null;
  squad_ids?: string;
  unassigned_squad_only?: boolean;
  assignee_id?: number | null;
  assignee_ids?: string;
  delivery_type?: string;
  status?: string;
  requested_month?: string;
  requested_from?: string;
  requested_to?: string;
  due_from?: string;
  due_to?: string;
  revisions_min?: number | null;
  revisions_max?: number | null;
  id_min?: number | null;
  id_max?: number | null;
  id_search?: string;
  title_search?: string;
  has_delivery_url?: boolean | null;
  quality_flag?: string;
  search?: string;
}

export interface DashboardClientsQuery extends DashboardSummaryQuery {
  page?: number;
  page_size?: number;
  table_client_ids?: string;
  table_client_search?: string;
  open_min?: number | null;
  open_max?: number | null;
  overdue_min?: number | null;
  overdue_max?: number | null;
  awaiting_min?: number | null;
  awaiting_max?: number | null;
  ontime_min?: number | null;
  ontime_max?: number | null;
  sort_by?: DashboardClientSortBy;
  sort_dir?: SortDirection;
}

export interface PaginatedClientSummariesResponse {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  reference_date: string;
  items: ClientSummaryItem[];
}

export interface DeliveryEventItem {
  id: number;
  delivery_id: number;
  actor_user_id: number | null;
  actor_label: string;
  event_type: string;
  from_status: string | null;
  to_status: string | null;
  comment: string | null;
  created_at: string;
}

export interface DeliveryItem {
  id: number;
  legacy_id: number | null;
  client_id: number;
  client_name: string;
  squad_id: number | null;
  squad_name: string | null;
  assignee_id: number | null;
  assignee_name: string | null;
  assignee_is_active: boolean | null;
  delivery_type: DeliveryType;
  raw_subtype: string | null;
  title: string;
  requested_date: string;
  due_date: string | null;
  delivered_date: string | null;
  status: DeliveryStatus;
  planning_approval_status: ApprovalStatus;
  final_approval_status: ApprovalStatus;
  revision_count: number | null;
  delivery_url: string | null;
  delivery_reference: string | null;
  notes: string | null;
  quality_flags: string[];
  is_currently_overdue: boolean;
  is_delivered_late: boolean;
  days_overdue: number;
  historical_delay_days: number;
  needs_reassignment: boolean;
  created_at: string;
  updated_at: string;
}

export interface DeliveryDetail extends DeliveryItem {
  events: DeliveryEventItem[];
}

export interface PaginatedDeliveriesResponse {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  reference_date: string;
  items: DeliveryItem[];
}

export interface DeliveryListQuery {
  page?: number;
  page_size?: number;
  search?: string;
  client_id?: number | null;
  client_ids?: string;
  squad_id?: number | null;
  squad_ids?: string;
  unassigned_squad_only?: boolean;
  assignee_id?: number | null;
  assignee_ids?: string;
  delivery_type?: string;
  status?: string;
  requested_month?: string;
  requested_from?: string;
  requested_to?: string;
  due_from?: string;
  due_to?: string;
  revisions_min?: number | null;
  revisions_max?: number | null;
  id_min?: number | null;
  id_max?: number | null;
  id_search?: string;
  title_search?: string;
  has_delivery_url?: boolean | null;
  overdue_only?: boolean;
  on_track_only?: boolean;
  delivered_late_only?: boolean;
  delivered_on_time_only?: boolean;
  awaiting_client_only?: boolean;
  needs_reassignment_only?: boolean;
  has_active_assignee_only?: boolean;
  changes_scope?: "planning" | "final";
  has_quality_flags?: boolean;
  quality_flag?: string;
  open_only?: boolean;
  sort_by?: DeliverySortBy;
  sort_dir?: SortDirection;
  reference_date?: string;
}

export interface DeliveryCreateRequest {
  client_id: number;
  squad_id?: number | null;
  assignee_id?: number | null;
  delivery_type: DeliveryType;
  raw_subtype?: string | null;
  title: string;
  requested_date: string;
  due_date: string;
  delivery_url?: string | null;
  notes?: string | null;
}

export interface DeliveryUpdateRequest {
  title?: string;
  due_date?: string | null;
  squad_id?: number | null;
  assignee_id?: number | null;
  delivery_url?: string | null;
  delivery_reference?: string | null;
  notes?: string | null;
  comment?: string | null;
}

export interface DeliveryReassignRequest {
  assignee_id: number;
  squad_id?: number | null;
  comment?: string | null;
}

export interface BulkReassignRequest {
  delivery_ids: number[];
  assignee_id: number;
  squad_id?: number | null;
  comment?: string | null;
}

export interface BulkReassignResponse {
  updated_count: number;
  delivery_ids: number[];
  assignee_name: string;
}

export interface DeliverySubmitRequest {
  delivery_url?: string | null;
  delivery_reference?: string | null;
  delivered_date?: string | null;
  comment?: string | null;
}

export interface DeliveryLifecycleActionRequest {
  comment: string;
}

export interface ResubmitPlanningRequest {
  due_date?: string | null;
  comment?: string | null;
}

export interface ApprovalDecisionRequest {
  decision: ApprovalDecision;
  comment?: string | null;
}

export interface ValidationFieldError {
  field: string;
  message: string;
  type: string;
}

export type ApiResult<T> =
  | { ok: true; data: T; status: number }
  | {
      ok: false;
      error: string;
      status: number;
      fieldErrors?: ValidationFieldError[];
    };
