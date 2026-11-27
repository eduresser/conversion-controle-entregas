import { CUTOFF_REFERENCE_DATE, QUALITY_FLAG_METADATA } from "./labels";
import type {
  DeliveriesLayoutMode,
  DeliverySortBy,
  DeliveryStatus,
  DeliveryType,
  InboxSectionKey,
  QuickFilterKey,
  ReferenceMode,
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
  qualityFlag: "",
  quickFilter: "all",
};

export interface WorkspaceUrlState {
  view: WorkspaceView;
  layout: DeliveriesLayoutMode;
  filters: FilterValues;
  sortBy: DeliverySortBy;
  sortDir: SortDirection;
  page: number;
  pageSize: 25 | 50 | 100;
  inboxSection: InboxSectionKey | null;
  deliveryId: number | null;
  fromView: "insights" | "inbox" | null;
  refDateParam: string | null;
  notice: "restricted_delivery" | null;
}

interface SearchParamsLike {
  get(name: string): string | null;
  toString(): string;
}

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
]);

const ANALYST_INBOX_SECTIONS = new Set<InboxSectionKey>([
  "orphans",
  "changes",
  "overdue",
  "all",
]);

const CLIENT_INBOX_SECTIONS = new Set<InboxSectionKey>([
  "final",
  "planning",
  "all",
]);

const POSITIVE_INT_RE = /^[1-9]\d*$/;
const YEAR_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const ISO_DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const SAFE_FLAG_RE = /^[a-z0-9_]{2,64}$/;

export function isValidIsoDateParam(value: string | null | undefined): value is string {
  return Boolean(value && ISO_DATE_RE.test(value.trim()));
}

function parsePositiveIntString(raw: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  return POSITIVE_INT_RE.test(trimmed) ? trimmed : "";
}

function parsePositiveIntNumber(raw: string | null): number | null {
  const clean = parsePositiveIntString(raw);
  return clean ? Number(clean) : null;
}

export function parseRefDateParam(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed === "today" || trimmed === "cutoff") {
    return trimmed;
  }
  if (ISO_DATE_RE.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function formatRefDateForUrl(
  referenceMode: ReferenceMode,
  referenceDate: string
): string | null {
  if (referenceMode === "today") {
    return "today";
  }
  if (
    referenceMode === "cutoff" ||
    referenceDate === CUTOFF_REFERENCE_DATE ||
    !ISO_DATE_RE.test(referenceDate)
  ) {
    return null;
  }
  return referenceDate;
}

export function resolveAssigneeFilterId(
  assigneeParam: string,
  user: UserProfile | null
): number | undefined {
  if (!user || user.role !== "analyst" || !assigneeParam) {
    return undefined;
  }
  if (assigneeParam === "me") {
    return user.assignee_id ?? undefined;
  }
  if (POSITIVE_INT_RE.test(assigneeParam)) {
    return Number(assigneeParam);
  }
  return undefined;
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
  let clientId = parsePositiveIntString(searchParams.get("client"));

  const rawSquad = (searchParams.get("squad") || "").trim();
  let squadId =
    rawSquad === "none" ? "none" : parsePositiveIntString(rawSquad);

  const rawAssignee = (searchParams.get("assignee") || "").trim();
  let assigneeId =
    rawAssignee === "me" ? "me" : parsePositiveIntString(rawAssignee);

  const rawType = (searchParams.get("type") || "").trim() as DeliveryType;
  const deliveryType = VALID_TYPES.has(rawType) ? rawType : "";

  const rawStatus = (searchParams.get("status") || "").trim() as DeliveryStatus;
  const status = VALID_STATUSES.has(rawStatus) ? rawStatus : "";

  const rawMonth = (searchParams.get("month") || "").trim();
  const requestedMonth = YEAR_MONTH_RE.test(rawMonth) ? rawMonth : "";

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

  const parsedPage = parsePositiveIntNumber(searchParams.get("page"));
  const page = parsedPage && parsedPage >= 1 ? parsedPage : 1;

  const rawSize = parsePositiveIntNumber(searchParams.get("size"));
  const pageSize: 25 | 50 | 100 =
    rawSize === 50 || rawSize === 100 ? rawSize : 25;

  const rawSection = (searchParams.get("section") || "").trim() as InboxSectionKey;
  let inboxSection: InboxSectionKey | null =
    ANALYST_INBOX_SECTIONS.has(rawSection) ||
    CLIENT_INBOX_SECTIONS.has(rawSection)
      ? rawSection
      : null;

  const deliveryId = parsePositiveIntNumber(searchParams.get("delivery"));

  const rawFrom = searchParams.get("from");
  const fromView: "insights" | "inbox" | null =
    rawFrom === "insights" || rawFrom === "inbox" ? rawFrom : null;

  const refDateParam = parseRefDateParam(searchParams.get("ref_date"));

  const rawNotice = searchParams.get("notice");
  const notice: "restricted_delivery" | null =
    rawNotice === "restricted_delivery" ? "restricted_delivery" : null;

  if (user) {
    if (user.role === "client") {
      clientId = "";
      squadId = "";
      assigneeId = "";
      qualityFlag = "";
      if (ANALYST_ONLY_QUICK_FILTERS.has(quickFilter)) {
        quickFilter = "all";
      }
      if (sortBy === "client") {
        sortBy = "priority";
        sortDir = "asc";
      }
      if (inboxSection && !CLIENT_INBOX_SECTIONS.has(inboxSection)) {
        inboxSection = null;
      }
    } else {
      if (assigneeId === "me" && user.assignee_id === null) {
        assigneeId = "";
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
      qualityFlag,
      quickFilter,
    },
    sortBy,
    sortDir,
    page: layout === "board" ? 1 : page,
    pageSize,
    inboxSection: view === "inbox" ? inboxSection : null,
    deliveryId,
    fromView: view === "deliveries" ? fromView : null,
    refDateParam,
    notice,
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
    if (state.layout === "table") {
      if (state.page > 1) {
        params.set("page", String(state.page));
      }
      if (state.pageSize !== 25) {
        params.set("size", String(state.pageSize));
      }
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

  if (
    state.refDateParam &&
    state.refDateParam !== "cutoff" &&
    state.refDateParam !== CUTOFF_REFERENCE_DATE
  ) {
    params.set("ref_date", state.refDateParam);
  }

  if (state.notice) {
    params.set("notice", state.notice);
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
    const refDate = parseRefDateParam(parsedUrl.searchParams.get("ref_date"));
    if (refDate && refDate !== "cutoff" && refDate !== CUTOFF_REFERENCE_DATE) {
      nextParams.set("ref_date", refDate);
    }
    const qs = nextParams.toString();
    return qs ? `${parsedUrl.pathname}?${qs}` : parsedUrl.pathname;
  }

  return "/";
}
