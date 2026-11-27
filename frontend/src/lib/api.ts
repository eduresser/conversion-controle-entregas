import type {
  ApiResult,
  ApprovalDecisionRequest,
  BulkReassignRequest,
  BulkReassignResponse,
  DashboardClientsQuery,
  DashboardSummaryQuery,
  DashboardSummaryResponse,
  DeliveryCreateRequest,
  DeliveryDetail,
  DeliveryLifecycleActionRequest,
  DeliveryListQuery,
  DeliveryReassignRequest,
  DeliverySubmitRequest,
  DeliveryUpdateRequest,
  DemoUserItem,
  LoginRequest,
  LoginResponse,
  MetadataResponse,
  PaginatedClientSummariesResponse,
  PaginatedDeliveriesResponse,
  ResubmitPlanningRequest,
  UserProfile,
  ValidationFieldError,
} from "./types";

function resolveApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  if (typeof window !== "undefined") {
    return `${window.location.protocol}//${window.location.hostname}:8000`;
  }
  return (
    process.env.INTERNAL_API_URL?.trim().replace(/\/+$/, "") ||
    "http://localhost:8000"
  );
}

function buildQueryString(
  params: Record<string, string | number | boolean | null | undefined>
): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") {
      continue;
    }
    if (typeof value === "boolean") {
      if (value) {
        searchParams.set(key, "true");
      }
      continue;
    }
    searchParams.set(key, String(value));
  }
  const serialized = searchParams.toString();
  return serialized ? `?${serialized}` : "";
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  token?: string | null;
  body?: unknown;
}

async function requestJson<T>(
  path: string,
  options: RequestOptions = {}
): Promise<ApiResult<T>> {
  const method = options.method || "GET";
  const url = `${resolveApiBaseUrl()}${path}`;
  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  try {
    const response = await fetch(url, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });

    let parsedBody: unknown = null;
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      parsedBody = await response.json();
    }

    if (!response.ok) {
      const errorRecord =
        parsedBody && typeof parsedBody === "object"
          ? (parsedBody as Record<string, unknown>)
          : {};
      const detailMessage =
        typeof errorRecord.detail === "string"
          ? errorRecord.detail
          : "Não foi possível concluir a operação solicitada.";
      const fieldErrors = Array.isArray(errorRecord.errors)
        ? (errorRecord.errors as ValidationFieldError[])
        : undefined;

      console.warn("Falha em chamada HTTP da API", {
        method,
        path,
        status: response.status,
      });

      return {
        ok: false,
        status: response.status,
        error: detailMessage,
        fieldErrors,
      };
    }

    return {
      ok: true,
      status: response.status,
      data: parsedBody as T,
    };
  } catch (networkError) {
    console.error("Erro de conexão ao comunicar com a API", {
      method,
      path,
      errorName:
        networkError instanceof Error ? networkError.name : "UnknownNetworkError",
    });
    return {
      ok: false,
      status: 0,
      error:
        "Não foi possível conectar ao servidor da API. Verifique se o backend está em execução.",
    };
  }
}

export const api = {
  login(payload: LoginRequest): Promise<ApiResult<LoginResponse>> {
    return requestJson<LoginResponse>("/api/auth/login", {
      method: "POST",
      body: payload,
    });
  },

  getMe(token: string): Promise<ApiResult<UserProfile>> {
    return requestJson<UserProfile>("/api/auth/me", {
      token,
    });
  },

  listDemoUsers(): Promise<ApiResult<DemoUserItem[]>> {
    return requestJson<DemoUserItem[]>("/api/auth/demo-users");
  },

  getMetadata(token: string): Promise<ApiResult<MetadataResponse>> {
    return requestJson<MetadataResponse>("/api/metadata", {
      token,
    });
  },

  getDashboardSummary(
    token: string,
    params: DashboardSummaryQuery = {}
  ): Promise<ApiResult<DashboardSummaryResponse>> {
    const qs = buildQueryString({
      reference_date: params.reference_date,
      client_id: params.client_id,
      client_ids: params.client_ids,
      squad_id: params.squad_id,
      squad_ids: params.squad_ids,
      unassigned_squad_only: params.unassigned_squad_only,
      assignee_id: params.assignee_id,
      assignee_ids: params.assignee_ids,
      delivery_type: params.delivery_type,
      status: params.status,
      requested_month: params.requested_month,
      requested_from: params.requested_from,
      requested_to: params.requested_to,
      due_from: params.due_from,
      due_to: params.due_to,
      revisions_min: params.revisions_min,
      revisions_max: params.revisions_max,
      id_min: params.id_min,
      id_max: params.id_max,
      id_search: params.id_search,
      title_search: params.title_search,
      has_delivery_url:
        params.has_delivery_url !== undefined && params.has_delivery_url !== null
          ? String(params.has_delivery_url)
          : undefined,
      quality_flag: params.quality_flag,
      search: params.search,
    });
    return requestJson<DashboardSummaryResponse>(`/api/dashboard/summary${qs}`, {
      token,
    });
  },

  listDashboardClients(
    token: string,
    params: DashboardClientsQuery = {}
  ): Promise<ApiResult<PaginatedClientSummariesResponse>> {
    const qs = buildQueryString({
      page: params.page ?? 1,
      page_size: params.page_size ?? 10,
      reference_date: params.reference_date,
      client_id: params.client_id,
      client_ids: params.client_ids,
      squad_id: params.squad_id,
      squad_ids: params.squad_ids,
      unassigned_squad_only: params.unassigned_squad_only,
      assignee_id: params.assignee_id,
      assignee_ids: params.assignee_ids,
      delivery_type: params.delivery_type,
      status: params.status,
      requested_month: params.requested_month,
      requested_from: params.requested_from,
      requested_to: params.requested_to,
      due_from: params.due_from,
      due_to: params.due_to,
      revisions_min: params.revisions_min,
      revisions_max: params.revisions_max,
      id_min: params.id_min,
      id_max: params.id_max,
      id_search: params.id_search,
      title_search: params.title_search,
      has_delivery_url:
        params.has_delivery_url !== undefined && params.has_delivery_url !== null
          ? String(params.has_delivery_url)
          : undefined,
      quality_flag: params.quality_flag,
      search: params.search,
      table_client_ids: params.table_client_ids,
      table_client_search: params.table_client_search,
      open_min: params.open_min,
      open_max: params.open_max,
      overdue_min: params.overdue_min,
      overdue_max: params.overdue_max,
      awaiting_min: params.awaiting_min,
      awaiting_max: params.awaiting_max,
      ontime_min: params.ontime_min,
      ontime_max: params.ontime_max,
      sort_by:
        params.sort_by && params.sort_by !== "default"
          ? params.sort_by
          : undefined,
      sort_dir:
        params.sort_by && params.sort_by !== "default"
          ? params.sort_dir
          : undefined,
    });
    return requestJson<PaginatedClientSummariesResponse>(
      `/api/dashboard/clients${qs}`,
      { token }
    );
  },

  listDeliveries(
    token: string,
    query: DeliveryListQuery
  ): Promise<ApiResult<PaginatedDeliveriesResponse>> {
    const qs = buildQueryString({
      page: query.page ?? 1,
      page_size: query.page_size ?? 25,
      search: query.search,
      client_id: query.client_id,
      client_ids: query.client_ids,
      squad_id: query.squad_id,
      squad_ids: query.squad_ids,
      unassigned_squad_only: query.unassigned_squad_only,
      assignee_id: query.assignee_id,
      assignee_ids: query.assignee_ids,
      delivery_type: query.delivery_type,
      status: query.status,
      requested_month: query.requested_month,
      requested_from: query.requested_from,
      requested_to: query.requested_to,
      due_from: query.due_from,
      due_to: query.due_to,
      revisions_min: query.revisions_min,
      revisions_max: query.revisions_max,
      id_min: query.id_min,
      id_max: query.id_max,
      id_search: query.id_search,
      title_search: query.title_search,
      has_delivery_url:
        query.has_delivery_url !== undefined && query.has_delivery_url !== null
          ? String(query.has_delivery_url)
          : undefined,
      overdue_only: query.overdue_only,
      on_track_only: query.on_track_only,
      delivered_late_only: query.delivered_late_only,
      delivered_on_time_only: query.delivered_on_time_only,
      awaiting_client_only: query.awaiting_client_only,
      needs_reassignment_only: query.needs_reassignment_only,
      has_active_assignee_only: query.has_active_assignee_only,
      changes_scope: query.changes_scope,
      has_quality_flags: query.has_quality_flags,
      quality_flag: query.quality_flag,
      open_only: query.open_only,
      sort_by: query.sort_by,
      sort_dir: query.sort_dir,
      reference_date: query.reference_date,
    });
    return requestJson<PaginatedDeliveriesResponse>(`/api/deliveries${qs}`, {
      token,
    });
  },

  getDeliveryById(
    token: string,
    deliveryId: number,
    referenceDate?: string
  ): Promise<ApiResult<DeliveryDetail>> {
    const qs = buildQueryString({ reference_date: referenceDate });
    return requestJson<DeliveryDetail>(`/api/deliveries/${deliveryId}${qs}`, {
      token,
    });
  },

  createDelivery(
    token: string,
    payload: DeliveryCreateRequest,
    referenceDate?: string
  ): Promise<ApiResult<DeliveryDetail>> {
    const qs = buildQueryString({ reference_date: referenceDate });
    return requestJson<DeliveryDetail>(`/api/deliveries${qs}`, {
      method: "POST",
      token,
      body: payload,
    });
  },

  updateDelivery(
    token: string,
    deliveryId: number,
    payload: DeliveryUpdateRequest,
    referenceDate?: string
  ): Promise<ApiResult<DeliveryDetail>> {
    const qs = buildQueryString({ reference_date: referenceDate });
    return requestJson<DeliveryDetail>(`/api/deliveries/${deliveryId}${qs}`, {
      method: "PATCH",
      token,
      body: payload,
    });
  },

  reassignDelivery(
    token: string,
    deliveryId: number,
    payload: DeliveryReassignRequest,
    referenceDate?: string
  ): Promise<ApiResult<DeliveryDetail>> {
    const qs = buildQueryString({ reference_date: referenceDate });
    return requestJson<DeliveryDetail>(
      `/api/deliveries/${deliveryId}/reassign${qs}`,
      {
        method: "POST",
        token,
        body: payload,
      }
    );
  },

  bulkReassignDeliveries(
    token: string,
    payload: BulkReassignRequest
  ): Promise<ApiResult<BulkReassignResponse>> {
    return requestJson<BulkReassignResponse>("/api/deliveries/bulk-reassign", {
      method: "POST",
      token,
      body: payload,
    });
  },

  submitDelivery(
    token: string,
    deliveryId: number,
    payload: DeliverySubmitRequest,
    referenceDate?: string
  ): Promise<ApiResult<DeliveryDetail>> {
    const qs = buildQueryString({ reference_date: referenceDate });
    return requestJson<DeliveryDetail>(
      `/api/deliveries/${deliveryId}/submit${qs}`,
      {
        method: "POST",
        token,
        body: payload,
      }
    );
  },

  resubmitPlanning(
    token: string,
    deliveryId: number,
    payload: ResubmitPlanningRequest,
    referenceDate?: string
  ): Promise<ApiResult<DeliveryDetail>> {
    const qs = buildQueryString({ reference_date: referenceDate });
    return requestJson<DeliveryDetail>(
      `/api/deliveries/${deliveryId}/resubmit-planning${qs}`,
      {
        method: "POST",
        token,
        body: payload,
      }
    );
  },

  decidePlanning(
    token: string,
    deliveryId: number,
    payload: ApprovalDecisionRequest,
    referenceDate?: string
  ): Promise<ApiResult<DeliveryDetail>> {
    const qs = buildQueryString({ reference_date: referenceDate });
    return requestJson<DeliveryDetail>(
      `/api/deliveries/${deliveryId}/planning-decision${qs}`,
      {
        method: "POST",
        token,
        body: payload,
      }
    );
  },

  decideFinal(
    token: string,
    deliveryId: number,
    payload: ApprovalDecisionRequest,
    referenceDate?: string
  ): Promise<ApiResult<DeliveryDetail>> {
    const qs = buildQueryString({ reference_date: referenceDate });
    return requestJson<DeliveryDetail>(
      `/api/deliveries/${deliveryId}/final-decision${qs}`,
      {
        method: "POST",
        token,
        body: payload,
      }
    );
  },

  cancelDelivery(
    token: string,
    deliveryId: number,
    payload: DeliveryLifecycleActionRequest,
    referenceDate?: string
  ): Promise<ApiResult<DeliveryDetail>> {
    const qs = buildQueryString({ reference_date: referenceDate });
    return requestJson<DeliveryDetail>(
      `/api/deliveries/${deliveryId}/cancel${qs}`,
      {
        method: "POST",
        token,
        body: payload,
      }
    );
  },

  reopenDelivery(
    token: string,
    deliveryId: number,
    payload: DeliveryLifecycleActionRequest,
    referenceDate?: string
  ): Promise<ApiResult<DeliveryDetail>> {
    const qs = buildQueryString({ reference_date: referenceDate });
    return requestJson<DeliveryDetail>(
      `/api/deliveries/${deliveryId}/reopen${qs}`,
      {
        method: "POST",
        token,
        body: payload,
      }
    );
  },
};
