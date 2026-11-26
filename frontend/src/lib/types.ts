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

export type QuickFilterKey =
  | "all"
  | "overdue"
  | "delivered_late"
  | "awaiting_client"
  | "needs_reassignment";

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

export interface DashboardSummaryResponse {
  reference_date: string;
  scoped_client_id: number | null;
  total_deliveries: number;
  open_deliveries: number;
  currently_overdue: number;
  on_track_open: number;
  awaiting_client_action: number;
  needs_reassignment: number;
  delivered_late_historical: number;
  approved_total: number;
  cancelled_total: number;
  by_squad: SquadBreakdownItem[];
  by_delivery_type: DeliveryTypeBreakdownItem[];
  by_status: StatusBreakdownItem[];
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
  squad_id?: number | null;
  assignee_id?: number | null;
  delivery_type?: string;
  status?: string;
  overdue_only?: boolean;
  delivered_late_only?: boolean;
  awaiting_client_only?: boolean;
  needs_reassignment_only?: boolean;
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
  status?: DeliveryStatus;
  delivery_url?: string | null;
  notes?: string | null;
  comment?: string | null;
}

export interface DeliveryReassignRequest {
  assignee_id: number;
  squad_id?: number | null;
  comment?: string | null;
}

export interface DeliverySubmitRequest {
  delivery_url: string;
  delivered_date?: string | null;
  comment?: string | null;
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
