import type {
  ApiResult,
  ApprovalDecisionRequest,
  DashboardSummaryResponse,
  DeliveryCreateRequest,
  DeliveryDetail,
  DeliveryListQuery,
  DeliveryReassignRequest,
  DeliverySubmitRequest,
  DeliveryUpdateRequest,
  DemoUserItem,
  LoginRequest,
  LoginResponse,
  MetadataResponse,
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
    params: { reference_date?: string; client_id?: number | null } = {}
  ): Promise<ApiResult<DashboardSummaryResponse>> {
    const qs = buildQueryString(params);
    return requestJson<DashboardSummaryResponse>(`/api/dashboard/summary${qs}`, {
      token,
    });
  },

  listDeliveries(
    token: string,
    query: DeliveryListQuery
  ): Promise<ApiResult<PaginatedDeliveriesResponse>> {
    const qs = buildQueryString({
      page: query.page ?? 1,
      page_size: query.page_size ?? 20,
      search: query.search,
      client_id: query.client_id,
      squad_id: query.squad_id,
      assignee_id: query.assignee_id,
      delivery_type: query.delivery_type,
      status: query.status,
      overdue_only: query.overdue_only,
      delivered_late_only: query.delivered_late_only,
      awaiting_client_only: query.awaiting_client_only,
      needs_reassignment_only: query.needs_reassignment_only,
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
};
