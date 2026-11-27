import assert from "node:assert/strict";
import test from "node:test";
import type { UserProfile } from "../types";
import {
  buildLoginRedirectUrl,
  parseWorkspaceUrlState,
  resolveAssigneeFilterId,
  sanitizeInternalPath,
  serializeWorkspaceUrl,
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

test("inbox section sanitization keeps role-valid sections and drops incompatible ones", () => {
  const agencyInbox = new URLSearchParams("view=inbox&section=orphans");
  assert.equal(
    serializeWorkspaceUrl(parseWorkspaceUrlState(agencyInbox, ANALYST_USER)),
    "/?view=inbox&section=orphans"
  );
  assert.equal(
    serializeWorkspaceUrl(parseWorkspaceUrlState(agencyInbox, CLIENT_USER)),
    "/?view=inbox"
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

test("serializeWorkspaceUrl omits default parameters and preserves Insights drill-down context", () => {
  const noisyDefaults = new URLSearchParams(
    "view=deliveries&layout=table&filter=all&sort=priority&dir=asc&page=1&size=25&ref_date=2026-10-31"
  );
  assert.equal(
    serializeWorkspaceUrl(parseWorkspaceUrlState(noisyDefaults, ANALYST_USER)),
    "/"
  );

  const drilldownParams = new URLSearchParams(
    "squad=none&month=2026-09&filter=delivered_late&sort=revisions&dir=desc&page=2&size=50&from=insights&ref_date=today"
  );
  const parsed = parseWorkspaceUrlState(drilldownParams, ANALYST_USER);
  assert.equal(parsed.filters.squadId, "none");
  assert.equal(parsed.filters.requestedMonth, "2026-09");
  assert.equal(parsed.filters.quickFilter, "delivered_late");
  assert.equal(parsed.sortBy, "revisions");
  assert.equal(parsed.sortDir, "desc");
  assert.equal(parsed.page, 2);
  assert.equal(parsed.pageSize, 50);
  assert.equal(parsed.fromView, "insights");
  assert.equal(parsed.refDateParam, "today");
  assert.equal(
    serializeWorkspaceUrl(parsed),
    "/?squad=none&month=2026-09&filter=delivered_late&sort=revisions&dir=desc&page=2&size=50&from=insights&ref_date=today"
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
