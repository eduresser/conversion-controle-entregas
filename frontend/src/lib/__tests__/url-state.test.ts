import assert from "node:assert/strict";
import test from "node:test";
import {
  mergeUniqueById,
  planWindowReload,
  resolveKanbanDrawerSelection,
} from "../lazy-list";
import type { DeliveryItem, DeliveryStatus, UserProfile } from "../types";
import {
  buildDeliveriesQueryFromFilters,
  buildLoginRedirectUrl,
  parseWorkspaceUrlState,
  resolveAssigneeFilterId,
  resolveAssigneeTokensForApi,
  sanitizeInternalPath,
  serializeWorkspaceUrl,
  toggleCsvToken,
} from "../url-state";

const ANALYST_USER: UserProfile = {
  id: 1,
  email: "analista@conversion.com.br",
  full_name: "Ana — Analista de Operações",
  role: "analyst",
  client_id: null,
  client_name: null,
  assignee_id: 7,
};

const CLIENT_USER: UserProfile = {
  id: 2,
  email: "cliente.vertice@conversion.com.br",
  full_name: "Portal Cliente — Grupo Vértice Saúde",
  role: "client",
  client_id: 12,
  client_name: "Grupo Vértice Saúde",
  assignee_id: null,
};

function stubDelivery(id: number, status: DeliveryStatus, title = `Item ${id}`): DeliveryItem {
  return {
    id,
    legacy_id: id,
    client_id: 12,
    client_name: "Grupo Vértice Saúde",
    squad_id: 1,
    squad_name: "Squad Azul",
    assignee_id: 7,
    assignee_name: "Ana",
    assignee_is_active: true,
    delivery_type: "content",
    raw_subtype: null,
    title,
    requested_date: "2026-10-01",
    due_date: "2026-10-15",
    delivered_date: null,
    status,
    planning_approval_status: "approved",
    final_approval_status: "pending",
    revision_count: 0,
    delivery_url: null,
    delivery_reference: null,
    notes: null,
    quality_flags: [],
    is_currently_overdue: false,
    is_delivered_late: false,
    days_overdue: 0,
    historical_delay_days: 0,
    needs_reassignment: false,
    created_at: "2026-10-01T10:00:00Z",
    updated_at: "2026-10-01T10:00:00Z",
  };
}

test("sanitizeInternalPath blocks external URLs, protocol-relative URLs, and login loops", () => {
  assert.equal(sanitizeInternalPath("https://attacker.org/phish"), "/");
  assert.equal(sanitizeInternalPath("//attacker.org/phish"), "/");
  assert.equal(sanitizeInternalPath("/\\attacker.org"), "/");
  assert.equal(sanitizeInternalPath("/login?next=/"), "/");
  assert.equal(buildLoginRedirectUrl("/"), "/login");
  assert.equal(buildLoginRedirectUrl("/login"), "/login");
  assert.equal(
    buildLoginRedirectUrl("/deliveries/42?from=%2F%3Fview%3Dinbox"),
    "/login?next=%2Fdeliveries%2F42%3Ffrom%3D%252F%253Fview%253Dinbox"
  );
});

test("parseWorkspaceUrlState strips agency-only parameters when accessed by a client user", () => {
  const analystUrl = new URLSearchParams(
    "client=5&squad=2&assignee=me&quality_flag=duplicate_merged&filter=needs_reassignment&sort=client&dir=desc&month=2026-10&type=content&delivery=42"
  );

  const clientState = parseWorkspaceUrlState(analystUrl, CLIENT_USER);
  assert.equal(clientState.filters.clientId, "");
  assert.equal(clientState.filters.squadId, "");
  assert.equal(clientState.filters.assigneeId, "");
  assert.equal(clientState.filters.qualityFlag, "");
  assert.equal(clientState.filters.quickFilter, "all");
  assert.equal(clientState.sortBy, "priority");
  assert.equal(clientState.sortDir, "asc");
  assert.equal(clientState.filters.requestedMonth, "2026-10");
  assert.equal(clientState.filters.deliveryType, "content");
  assert.equal(clientState.deliveryId, 42);

  assert.equal(
    serializeWorkspaceUrl(clientState),
    "/?type=content&month=2026-10&delivery=42"
  );
});

test("inbox section sanitization keeps role-valid sections, migrates legacy keys, and drops incompatible ones", () => {
  const agencyInbox = new URLSearchParams("view=inbox&section=production");
  assert.equal(
    serializeWorkspaceUrl(parseWorkspaceUrlState(agencyInbox, ANALYST_USER)),
    "/?view=inbox&section=production"
  );
  assert.equal(
    serializeWorkspaceUrl(parseWorkspaceUrlState(agencyInbox, CLIENT_USER)),
    "/?view=inbox"
  );

  const legacyChanges = new URLSearchParams("view=inbox&section=changes");
  assert.equal(
    serializeWorkspaceUrl(parseWorkspaceUrlState(legacyChanges, ANALYST_USER)),
    "/?view=inbox&section=planning_changes"
  );

  const clientInbox = new URLSearchParams("view=inbox&section=planning");
  assert.equal(
    serializeWorkspaceUrl(parseWorkspaceUrlState(clientInbox, CLIENT_USER)),
    "/?view=inbox&section=planning"
  );
  assert.equal(
    serializeWorkspaceUrl(parseWorkspaceUrlState(clientInbox, ANALYST_USER)),
    "/?view=inbox"
  );
});

test("serializeWorkspaceUrl strips legacy pagination params while preserving Insights drill-down context", () => {
  const noisyDefaults = new URLSearchParams(
    "view=deliveries&layout=table&filter=all&sort=priority&dir=asc&page=1&size=25&ref_date=2026-10-31"
  );
  assert.equal(
    serializeWorkspaceUrl(parseWorkspaceUrlState(noisyDefaults, ANALYST_USER)),
    "/"
  );

  const drilldownParams = new URLSearchParams(
    "squad=none&month=2026-09&filter=delivered_late&sort=revisions&dir=desc&page=3&size=100&from=insights&ref_date=today"
  );
  const parsed = parseWorkspaceUrlState(drilldownParams, ANALYST_USER);
  assert.equal(parsed.filters.squadId, "none");
  assert.equal(parsed.filters.requestedMonth, "2026-09");
  assert.equal(parsed.filters.quickFilter, "delivered_late");
  assert.equal(parsed.sortBy, "revisions");
  assert.equal(parsed.sortDir, "desc");
  assert.equal(parsed.fromView, "insights");
  assert.equal(
    serializeWorkspaceUrl(parsed),
    "/?squad=none&month=2026-09&filter=delivered_late&sort=revisions&dir=desc&from=insights"
  );
});

test("resolveAssigneeFilterId resolves 'me' dynamically for analysts and ignores clients", () => {
  assert.equal(resolveAssigneeFilterId("me", ANALYST_USER), 7);
  assert.equal(resolveAssigneeFilterId("14", ANALYST_USER), 14);
  assert.equal(resolveAssigneeFilterId("me", CLIENT_USER), undefined);
  assert.equal(resolveAssigneeFilterId("14", CLIENT_USER), undefined);
});

test("sanitizeInternalPath sanitizes return 'from' query on /deliveries/[id] for the target user role", () => {
  const rawReturn =
    "/deliveries/108?from=%2F%3Fsquad%3D2%26type%3Dreport%26filter%3Dneeds_reassignment";
  assert.equal(
    sanitizeInternalPath(rawReturn, ANALYST_USER),
    "/deliveries/108?from=%2F%3Fsquad%3D2%26type%3Dreport%26filter%3Dneeds_reassignment"
  );
  assert.equal(
    sanitizeInternalPath(rawReturn, CLIENT_USER),
    "/deliveries/108?from=%2F%3Ftype%3Dreport"
  );
});

test("mergeUniqueById deduplicates shifted items across lazy-load batches and updates edited fields in place", () => {
  const batch1 = [
    stubDelivery(10, "in_production", "Original 10"),
    stubDelivery(11, "in_production", "Original 11"),
  ];
  const batch2WithOverlap = [
    stubDelivery(11, "in_production", "Updated 11"),
    stubDelivery(12, "in_production", "Fresh 12"),
  ];
  const merged = mergeUniqueById(batch1, batch2WithOverlap, (d) => d.id);
  assert.deepEqual(
    merged.map((d) => [d.id, d.title]),
    [
      [10, "Original 10"],
      [11, "Updated 11"],
      [12, "Fresh 12"],
    ]
  );
});

test("planWindowReload builds contiguous API chunks without exceeding backend max page_size", () => {
  assert.deepEqual(planWindowReload(0, 30, 200), [{ page: 1, pageSize: 30 }]);
  assert.deepEqual(planWindowReload(90, 30, 200), [{ page: 1, pageSize: 90 }]);
  assert.deepEqual(planWindowReload(240, 30, 200), [
    { page: 1, pageSize: 120 },
    { page: 2, pageSize: 120 },
  ]);
  assert.deepEqual(planWindowReload(450, 30, 200), [
    { page: 1, pageSize: 150 },
    { page: 2, pageSize: 150 },
    { page: 3, pageSize: 150 },
  ]);
});

test("resolveKanbanDrawerSelection isolates navigation to the active column and prefetches near the column end", () => {
  const columns = {
    pending_planning: { items: [stubDelivery(1, "pending_planning")], total: 1 },
    in_production: {
      items: [
        stubDelivery(21, "in_production"),
        stubDelivery(22, "in_production"),
        stubDelivery(23, "in_production"),
      ],
      total: 10,
    },
    pending_approval: { items: [stubDelivery(31, "pending_approval")], total: 1 },
    changes_requested: { items: [], total: 0 },
    approved: { items: [stubDelivery(41, "approved")], total: 909 },
    cancelled: { items: [stubDelivery(51, "cancelled")], total: 19 },
  };
  const visible: DeliveryStatus[] = [
    "pending_planning",
    "in_production",
    "pending_approval",
    "changes_requested",
    "approved",
  ];

  const firstInCol = resolveKanbanDrawerSelection(columns, visible, 21, null);
  assert.equal(firstInCol.activeStatus, "in_production");
  assert.deepEqual(firstInCol.orderedIds, [21, 22, 23]);
  assert.equal(firstInCol.shouldPrefetchMore, false);

  const nearEndInCol = resolveKanbanDrawerSelection(columns, visible, 22, null);
  assert.equal(nearEndInCol.activeStatus, "in_production");
  assert.deepEqual(nearEndInCol.orderedIds, [21, 22, 23]);
  assert.equal(nearEndInCol.shouldPrefetchMore, true);

  const hiddenCancelled = resolveKanbanDrawerSelection(columns, visible, 51, null);
  assert.equal(hiddenCancelled.activeStatus, "cancelled");
  assert.deepEqual(hiddenCancelled.orderedIds, [51]);
});

test("multi-column Excel filters serialize cleanly, map to API queries, and sanitize agency fields for clients", () => {
  const raw = new URLSearchParams(
    "client=2,5,2,invalid&squad=1,none&assignee=me,14,inactive&type=content,analysis,bogus&status=in_production,pending_approval&req_from=2026-09-01&due_to=2026-10-31&rev_min=0&rev_max=3&id_min=10&title=SEO&has_url=yes&sort=owner&dir=desc"
  );

  const analystState = parseWorkspaceUrlState(raw, ANALYST_USER);
  assert.equal(analystState.filters.clientId, "2,5");
  assert.equal(analystState.filters.squadId, "1,none");
  assert.equal(analystState.filters.assigneeId, "me,14,inactive");
  assert.equal(analystState.filters.deliveryType, "content,analysis");
  assert.equal(analystState.filters.status, "in_production,pending_approval");
  assert.equal(analystState.filters.requestedFrom, "2026-09-01");
  assert.equal(analystState.filters.dueTo, "2026-10-31");
  assert.equal(analystState.filters.revisionsMin, "0");
  assert.equal(analystState.filters.revisionsMax, "3");
  assert.equal(analystState.filters.idMin, "10");
  assert.equal(analystState.filters.titleSearch, "SEO");
  assert.equal(analystState.filters.hasDeliveryUrl, "yes");
  assert.equal(analystState.sortBy, "owner");
  assert.equal(analystState.sortDir, "desc");

  assert.equal(
    resolveAssigneeTokensForApi(analystState.filters.assigneeId, ANALYST_USER),
    "7,14,inactive"
  );

  const apiQuery = buildDeliveriesQueryFromFilters(
    analystState.filters,
    ANALYST_USER,
    analystState.sortBy,
    analystState.sortDir,
    "2026-10-31"
  );
  assert.equal(apiQuery.client_ids, "2,5");
  assert.equal(apiQuery.squad_ids, "1,none");
  assert.equal(apiQuery.assignee_ids, "7,14,inactive");
  assert.equal(apiQuery.revisions_min, 0);
  assert.equal(apiQuery.revisions_max, 3);
  assert.equal(apiQuery.has_delivery_url, true);

  const clientState = parseWorkspaceUrlState(raw, CLIENT_USER);
  assert.equal(clientState.filters.clientId, "");
  assert.equal(clientState.filters.squadId, "");
  assert.equal(clientState.filters.assigneeId, "");
  assert.equal(clientState.sortBy, "priority");
  assert.equal(clientState.sortDir, "asc");
  assert.equal(clientState.filters.deliveryType, "content,analysis");
  assert.equal(clientState.filters.revisionsMin, "0");

  assert.equal(toggleCsvToken("2,5", "5"), "2");
  assert.equal(toggleCsvToken("2", "5"), "2,5");
});
