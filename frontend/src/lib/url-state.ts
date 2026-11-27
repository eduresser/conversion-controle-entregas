import { QUALITY_FLAG_METADATA } from "./labels";
import type {
  DashboardSummaryQuery,
  DeliveriesLayoutMode,
  DeliveryListQuery,
  DeliverySortBy,
  DeliveryStatus,
  DeliveryType,
  InboxSectionKey,
  QuickFilterKey,
  SortDirection,
  UserProfile,
  WorkspaceView,
} from "./types";

export interface FilterValues {
  search: string;
  clientId: string;
  squadId: string;
  assigneeId: string;
  deliveryType: string;
  status: string;
  requestedMonth: string;
  requestedFrom: string;
  requestedTo: string;
  dueFrom: string;
  dueTo: string;
  revisionsMin: string;
  revisionsMax: string;
  idSearch: string;
  idMin: string;
  idMax: string;
  titleSearch: string;
  hasDeliveryUrl: "" | "yes" | "no";
  qualityFlag: string;
  quickFilter: QuickFilterKey;
}

export const INITIAL_FILTERS: FilterValues = {
  search: "",
  clientId: "",
  squadId: "",
  assigneeId: "",
  deliveryType: "",
  status: "",
  requestedMonth: "",
  requestedFrom: "",
  requestedTo: "",
  dueFrom: "",
  dueTo: "",
  revisionsMin: "",
  revisionsMax: "",
  idSearch: "",
  idMin: "",
  idMax: "",
  titleSearch: "",
  hasDeliveryUrl: "",
  qualityFlag: "",
  quickFilter: "all",
};

export interface WorkspaceUrlState {
  view: WorkspaceView;
  layout: DeliveriesLayoutMode;
  filters: FilterValues;
  sortBy: DeliverySortBy;
  sortDir: SortDirection;
  inboxSection: InboxSectionKey | null;
  deliveryId: number | null;
  fromView: "insights" | "inbox" | null;
}

interface SearchParamsLike {
  get(name: string): string | null;
  toString(): string;
}

const FLASH_NOTICE_STORAGE_KEY = "conversion_flash_notice";

const VALID_TYPES = new Set<DeliveryType>(["report", "analysis", "content"]);

const VALID_STATUSES = new Set<DeliveryStatus>([
  "pending_planning",
  "in_production",
  "pending_approval",
  "changes_requested",
  "approved",
  "cancelled",
]);

const VALID_QUICK_FILTERS = new Set<QuickFilterKey>([
  "all",
  "open",
  "overdue",
  "on_track",
  "delivered_late",
  "delivered_on_time",
  "awaiting_client",
  "needs_reassignment",
  "has_quality_flags",
]);

const ANALYST_ONLY_QUICK_FILTERS = new Set<QuickFilterKey>([
  "needs_reassignment",
  "has_quality_flags",
]);

const VALID_SORTS = new Set<DeliverySortBy>([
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
]);

const ANALYST_INBOX_SECTIONS = new Set<InboxSectionKey>([
  "orphans",
  "planning_changes",
  "production",
  "final_changes",
  "all",
]);

const CLIENT_INBOX_SECTIONS = new Set<InboxSectionKey>([
  "planning",
  "final",
  "all",
]);

const POSITIVE_INT_RE = /^[1-9]\d*$/;
const NON_NEGATIVE_INT_RE = /^\d+$/;
const YEAR_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const ISO_DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const SAFE_FLAG_RE = /^[a-z0-9_]{2,64}$/;

export function splitCsvTokens(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

export function joinCsvTokens(tokens: string[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of tokens) {
    const trimmed = token.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out.join(",");
}

export function toggleCsvToken(currentCsv: string, token: string): string {
  const list = splitCsvTokens(currentCsv);
  const exists = list.includes(token);
  return joinCsvTokens(
    exists ? list.filter((item) => item !== token) : [...list, token]
  );
}

function parsePositiveIntString(raw: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  return POSITIVE_INT_RE.test(trimmed) ? trimmed : "";
}

function parseNonNegativeIntString(raw: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  return NON_NEGATIVE_INT_RE.test(trimmed) ? String(Number(trimmed)) : "";
}

function parseIsoDateString(raw: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  return ISO_DATE_RE.test(trimmed) ? trimmed : "";
}

function parsePositiveIntNumber(raw: string | null): number | null {
  const clean = parsePositiveIntString(raw);
  return clean ? Number(clean) : null;
}

function parsePositiveIntCsv(raw: string | null): string {
  return joinCsvTokens(
    splitCsvTokens(raw).filter((token) => POSITIVE_INT_RE.test(token))
  );
}

function parseSquadCsv(raw: string | null): string {
  return joinCsvTokens(
    splitCsvTokens(raw)
      .map((t) => (t.toLowerCase() === "none" ? "none" : t))
      .filter((t) => t === "none" || POSITIVE_INT_RE.test(t))
  );
}

function parseAssigneeCsv(raw: string | null): string {
  return joinCsvTokens(
    splitCsvTokens(raw)
      .map((t) => {
        const lower = t.toLowerCase();
        if (lower === "me" || lower === "none" || lower === "inactive") {
          return lower;
        }
        return t;
      })
      .filter(
        (t) =>
          t === "me" ||
          t === "none" ||
          t === "inactive" ||
          POSITIVE_INT_RE.test(t)
      )
  );
}

function parseEnumCsv<T extends string>(
  raw: string | null,
  validSet: Set<T>
): string {
  return joinCsvTokens(
    splitCsvTokens(raw).filter((token) => validSet.has(token as T))
  );
}

export function resolveAssigneeFilterId(
  assigneeParam: string,
  user: UserProfile | null
): number | undefined {
  if (!user || user.role !== "analyst" || !assigneeParam) {
    return undefined;
  }
  const tokens = splitCsvTokens(assigneeParam);
  if (tokens.length !== 1) {
    return undefined;
  }
  const single = tokens[0];
  if (single === "me") {
    return user.assignee_id ?? undefined;
  }
  if (POSITIVE_INT_RE.test(single)) {
    return Number(single);
  }
  return undefined;
}

export function resolveAssigneeTokensForApi(
  assigneeParam: string,
  user: UserProfile | null
): string | undefined {
  if (!user || user.role !== "analyst" || !assigneeParam) {
    return undefined;
  }
  const resolved: string[] = [];
  for (const token of splitCsvTokens(assigneeParam)) {
    if (token === "me") {
      if (user.assignee_id !== null) {
        resolved.push(String(user.assignee_id));
      }
    } else if (
      token === "none" ||
      token === "inactive" ||
      POSITIVE_INT_RE.test(token)
    ) {
      resolved.push(token);
    }
  }
  const joined = joinCsvTokens(resolved);
  return joined || undefined;
}

export function buildScopeQueryFromFilters(
  filters: FilterValues,
  user: UserProfile | null
): Omit<DashboardSummaryQuery, "reference_date"> {
  const isAnalyst = user?.role === "analyst";
  const clientCsv = isAnalyst ? parsePositiveIntCsv(filters.clientId) : "";
  const squadCsv = isAnalyst ? parseSquadCsv(filters.squadId) : "";
  const assigneeCsv = resolveAssigneeTokensForApi(filters.assigneeId, user);
  const typeCsv = parseEnumCsv(filters.deliveryType, VALID_TYPES);
  const statusCsv = parseEnumCsv(filters.status, VALID_STATUSES);

  return {
    client_ids: clientCsv || undefined,
    squad_ids: squadCsv || undefined,
    assignee_ids: assigneeCsv,
    delivery_type: typeCsv || undefined,
    status: statusCsv || undefined,
    requested_month: filters.requestedMonth || undefined,
    requested_from: filters.requestedFrom || undefined,
    requested_to: filters.requestedTo || undefined,
    due_from: filters.dueFrom || undefined,
    due_to: filters.dueTo || undefined,
    revisions_min: filters.revisionsMin ? Number(filters.revisionsMin) : undefined,
    revisions_max: filters.revisionsMax ? Number(filters.revisionsMax) : undefined,
    id_min: filters.idMin ? Number(filters.idMin) : undefined,
    id_max: filters.idMax ? Number(filters.idMax) : undefined,
    id_search: filters.idSearch.trim() || undefined,
    title_search: filters.titleSearch.trim() || undefined,
    has_delivery_url:
      filters.hasDeliveryUrl === "yes"
        ? true
        : filters.hasDeliveryUrl === "no"
          ? false
          : undefined,
    quality_flag:
      isAnalyst && filters.qualityFlag ? filters.qualityFlag : undefined,
    search: filters.search.trim() || undefined,
  };
}

export function buildDeliveriesQueryFromFilters(
  filters: FilterValues,
  user: UserProfile | null,
  sortBy: DeliverySortBy,
  sortDir: SortDirection,
  referenceDate: string
): Omit<DeliveryListQuery, "page" | "page_size"> {
  const scope = buildScopeQueryFromFilters(filters, user);
  const qf = filters.quickFilter;
  return {
    ...scope,
    open_only: qf === "open",
    overdue_only: qf === "overdue",
    on_track_only: qf === "on_track",
    delivered_late_only: qf === "delivered_late",
    delivered_on_time_only: qf === "delivered_on_time",
    awaiting_client_only: qf === "awaiting_client",
    needs_reassignment_only: qf === "needs_reassignment",
    has_quality_flags: qf === "has_quality_flags",
    sort_by: sortBy,
    sort_dir: sortDir,
    reference_date: referenceDate,
  };
}

export function parseWorkspaceUrlState(
  searchParams: SearchParamsLike,
  user?: UserProfile | null
): WorkspaceUrlState {
  const rawView = searchParams.get("view");
  const view: WorkspaceView =
    rawView === "inbox" || rawView === "insights" ? rawView : "deliveries";

  const rawLayout = searchParams.get("layout");
  const layout: DeliveriesLayoutMode = rawLayout === "board" ? "board" : "table";

  const search = (searchParams.get("q") || "").slice(0, 160);
  let clientId = parsePositiveIntCsv(searchParams.get("client"));
  let squadId = parseSquadCsv(searchParams.get("squad"));
  let assigneeId = parseAssigneeCsv(searchParams.get("assignee"));
  const deliveryType = parseEnumCsv(searchParams.get("type"), VALID_TYPES);
  const status = parseEnumCsv(searchParams.get("status"), VALID_STATUSES);

  const rawMonth = (searchParams.get("month") || "").trim();
  const requestedMonth = YEAR_MONTH_RE.test(rawMonth) ? rawMonth : "";
  const requestedFrom = parseIsoDateString(searchParams.get("req_from"));
  const requestedTo = parseIsoDateString(searchParams.get("req_to"));
  const dueFrom = parseIsoDateString(searchParams.get("due_from"));
  const dueTo = parseIsoDateString(searchParams.get("due_to"));

  const revisionsMin = parseNonNegativeIntString(searchParams.get("rev_min"));
  const revisionsMax = parseNonNegativeIntString(searchParams.get("rev_max"));
  const idSearch = (searchParams.get("id_q") || "").trim().slice(0, 32);
  const idMin = parsePositiveIntString(searchParams.get("id_min"));
  const idMax = parsePositiveIntString(searchParams.get("id_max"));
  const titleSearch = (searchParams.get("title") || "").slice(0, 120);

  const rawHasUrl = (searchParams.get("has_url") || "").trim();
  const hasDeliveryUrl: "" | "yes" | "no" =
    rawHasUrl === "yes" || rawHasUrl === "no" ? rawHasUrl : "";

  const rawQualityFlag = (searchParams.get("quality_flag") || "").trim();
  let qualityFlag =
    SAFE_FLAG_RE.test(rawQualityFlag) &&
    (rawQualityFlag in QUALITY_FLAG_METADATA || rawQualityFlag.length >= 3)
      ? rawQualityFlag
      : "";

  const rawFilter = (searchParams.get("filter") || "").trim() as QuickFilterKey;
  let quickFilter: QuickFilterKey = VALID_QUICK_FILTERS.has(rawFilter)
    ? rawFilter
    : "all";

  const rawSort = (searchParams.get("sort") || "").trim() as DeliverySortBy;
  let sortBy: DeliverySortBy = VALID_SORTS.has(rawSort) ? rawSort : "priority";

  const rawDir = (searchParams.get("dir") || "").trim();
  let sortDir: SortDirection = rawDir === "desc" ? "desc" : "asc";
  if (sortBy === "priority") {
    sortDir = "asc";
  }

  const rawSectionInput = (searchParams.get("section") || "").trim();
  const normalizedSection = (
    rawSectionInput === "changes"
      ? "planning_changes"
      : rawSectionInput === "overdue"
        ? "production"
        : rawSectionInput
  ) as InboxSectionKey;
  let inboxSection: InboxSectionKey | null =
    ANALYST_INBOX_SECTIONS.has(normalizedSection) ||
    CLIENT_INBOX_SECTIONS.has(normalizedSection)
      ? normalizedSection
      : null;

  const deliveryId = parsePositiveIntNumber(searchParams.get("delivery"));

  const rawFrom = searchParams.get("from");
  const fromView: "insights" | "inbox" | null =
    rawFrom === "insights" || rawFrom === "inbox" ? rawFrom : null;

  if (user) {
    if (user.role === "client") {
      clientId = "";
      squadId = "";
      assigneeId = "";
      qualityFlag = "";
      if (ANALYST_ONLY_QUICK_FILTERS.has(quickFilter)) {
        quickFilter = "all";
      }
      if (sortBy === "client" || sortBy === "owner") {
        sortBy = "priority";
        sortDir = "asc";
      }
      if (inboxSection && !CLIENT_INBOX_SECTIONS.has(inboxSection)) {
        inboxSection = null;
      }
    } else {
      if (user.assignee_id === null) {
        assigneeId = joinCsvTokens(
          splitCsvTokens(assigneeId).filter((t) => t !== "me")
        );
      }
      if (inboxSection && !ANALYST_INBOX_SECTIONS.has(inboxSection)) {
        inboxSection = null;
      }
    }
  }

  return {
    view,
    layout,
    filters: {
      search,
      clientId,
      squadId,
      assigneeId,
      deliveryType,
      status,
      requestedMonth,
      requestedFrom,
      requestedTo,
      dueFrom,
      dueTo,
      revisionsMin,
      revisionsMax,
      idSearch,
      idMin,
      idMax,
      titleSearch,
      hasDeliveryUrl,
      qualityFlag,
      quickFilter,
    },
    sortBy,
    sortDir,
    inboxSection: view === "inbox" ? inboxSection : null,
    deliveryId,
    fromView: view === "deliveries" ? fromView : null,
  };
}

export function serializeWorkspaceUrl(state: WorkspaceUrlState): string {
  const params = new URLSearchParams();

  if (state.view !== "deliveries") {
    params.set("view", state.view);
  }

  if (state.view === "deliveries" && state.layout === "board") {
    params.set("layout", "board");
  }

  if (state.view !== "inbox") {
    const trimmedSearch = state.filters.search.trim();
    if (trimmedSearch) {
      params.set("q", trimmedSearch);
    }
    if (state.filters.clientId) {
      params.set("client", state.filters.clientId);
    }
    if (state.filters.squadId) {
      params.set("squad", state.filters.squadId);
    }
    if (state.filters.assigneeId) {
      params.set("assignee", state.filters.assigneeId);
    }
    if (state.filters.deliveryType) {
      params.set("type", state.filters.deliveryType);
    }
    if (state.filters.status) {
      params.set("status", state.filters.status);
    }
    if (state.filters.requestedMonth) {
      params.set("month", state.filters.requestedMonth);
    }
    if (state.filters.requestedFrom) {
      params.set("req_from", state.filters.requestedFrom);
    }
    if (state.filters.requestedTo) {
      params.set("req_to", state.filters.requestedTo);
    }
    if (state.filters.dueFrom) {
      params.set("due_from", state.filters.dueFrom);
    }
    if (state.filters.dueTo) {
      params.set("due_to", state.filters.dueTo);
    }
    if (state.filters.revisionsMin) {
      params.set("rev_min", state.filters.revisionsMin);
    }
    if (state.filters.revisionsMax) {
      params.set("rev_max", state.filters.revisionsMax);
    }
    const trimmedIdSearch = state.filters.idSearch.trim();
    if (trimmedIdSearch) {
      params.set("id_q", trimmedIdSearch);
    }
    if (state.filters.idMin) {
      params.set("id_min", state.filters.idMin);
    }
    if (state.filters.idMax) {
      params.set("id_max", state.filters.idMax);
    }
    const trimmedTitle = state.filters.titleSearch.trim();
    if (trimmedTitle) {
      params.set("title", trimmedTitle);
    }
    if (state.filters.hasDeliveryUrl) {
      params.set("has_url", state.filters.hasDeliveryUrl);
    }
    if (state.filters.qualityFlag) {
      params.set("quality_flag", state.filters.qualityFlag);
    }
  }

  if (state.view === "deliveries") {
    if (state.filters.quickFilter !== "all") {
      params.set("filter", state.filters.quickFilter);
    }
    if (state.sortBy !== "priority") {
      params.set("sort", state.sortBy);
      params.set("dir", state.sortDir);
    }
    if (state.fromView) {
      params.set("from", state.fromView);
    }
  }

  if (state.view === "inbox" && state.inboxSection) {
    params.set("section", state.inboxSection);
  }

  if (state.deliveryId && state.deliveryId > 0) {
    params.set("delivery", String(state.deliveryId));
  }

  const qs = params.toString();
  return qs ? `/?${qs}` : "/";
}

export function hasActiveScopeFilters(filters: FilterValues): boolean {
  return Boolean(
    filters.search.trim() ||
      filters.clientId ||
      filters.squadId ||
      filters.assigneeId ||
      filters.deliveryType ||
      filters.status ||
      filters.requestedMonth ||
      filters.requestedFrom ||
      filters.requestedTo ||
      filters.dueFrom ||
      filters.dueTo ||
      filters.revisionsMin ||
      filters.revisionsMax ||
      filters.idSearch.trim() ||
      filters.idMin ||
      filters.idMax ||
      filters.titleSearch.trim() ||
      filters.hasDeliveryUrl ||
      filters.qualityFlag ||
      filters.quickFilter !== "all"
  );
}

export function buildLoginRedirectUrl(currentPathWithSearch: string): string {
  const cleaned = currentPathWithSearch.trim();
  if (
    !cleaned ||
    cleaned === "/" ||
    !cleaned.startsWith("/") ||
    cleaned.startsWith("//") ||
    cleaned.startsWith("/login")
  ) {
    return "/login";
  }
  return `/login?next=${encodeURIComponent(cleaned)}`;
}

export function sanitizeInternalPath(
  rawPath: string | null | undefined,
  user?: UserProfile | null
): string {
  if (!rawPath) {
    return "/";
  }
  const trimmed = rawPath.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/login") ||
    trimmed.includes("\\")
  ) {
    return "/";
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed, "http://conversion.local");
  } catch {
    return "/";
  }

  if (parsedUrl.origin !== "http://conversion.local") {
    return "/";
  }

  if (parsedUrl.pathname === "/") {
    const parsedState = parseWorkspaceUrlState(parsedUrl.searchParams, user);
    return serializeWorkspaceUrl(parsedState);
  }

  if (/^\/deliveries\/[1-9]\d*$/.test(parsedUrl.pathname)) {
    const nextParams = new URLSearchParams();
    const fromParam = parsedUrl.searchParams.get("from");
    if (fromParam) {
      const cleanFrom = sanitizeInternalPath(fromParam, user);
      if (cleanFrom !== "/") {
        nextParams.set("from", cleanFrom);
      }
    }
    const qs = nextParams.toString();
    return qs ? `${parsedUrl.pathname}?${qs}` : parsedUrl.pathname;
  }

  return "/";
}

export function setRedirectNotice(message: string): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(FLASH_NOTICE_STORAGE_KEY, message);
  } catch {
    void 0;
  }
}

export function consumeRedirectNotice(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const msg = window.sessionStorage.getItem(FLASH_NOTICE_STORAGE_KEY);
    if (msg) {
      window.sessionStorage.removeItem(FLASH_NOTICE_STORAGE_KEY);
      return msg;
    }
  } catch {
    void 0;
  }
  return null;
}
