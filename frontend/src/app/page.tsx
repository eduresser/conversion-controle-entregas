"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Info,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { ActionInboxView } from "@/components/ActionInboxView";
import { AppShell } from "@/components/AppShell";
import { CommandPalette } from "@/components/CommandPalette";
import { DeliveryDrawer } from "@/components/DeliveryDrawer";
import { DeliveryFilters, type FilterValues } from "@/components/DeliveryFilters";
import { DeliveryTable } from "@/components/DeliveryTable";
import { InsightsView, type InsightJumpTarget } from "@/components/InsightsView";
import { KanbanBoard } from "@/components/KanbanBoard";
import { KpiCards } from "@/components/KpiCards";
import { NewDeliveryModal } from "@/components/NewDeliveryModal";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type {
  DashboardSummaryResponse,
  DeliveriesLayoutMode,
  DeliverySortBy,
  InboxSectionKey,
  MetadataResponse,
  PaginatedDeliveriesResponse,
  QuickFilterKey,
  TableColumnKey,
  WorkspaceView,
} from "@/lib/types";
import {
  INITIAL_FILTERS,
  buildLoginRedirectUrl,
  formatRefDateForUrl,
  parseWorkspaceUrlState,
  resolveAssigneeFilterId,
  serializeWorkspaceUrl,
  type WorkspaceUrlState,
} from "@/lib/url-state";

const DEFAULT_ANALYST_COLUMNS: TableColumnKey[] = [
  "client",
  "type",
  "owner",
  "due_date",
  "status",
];

const DEFAULT_CLIENT_COLUMNS: TableColumnKey[] = [
  "type",
  "requested_date",
  "due_date",
  "status",
  "revisions",
];

const COLUMNS_STORAGE_PREFIX = "conversion_visible_cols_";

function WorkspaceScreen() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    user,
    token,
    isHydrated,
    referenceDate,
    referenceMode,
    logout,
    applyReferenceParam,
  } = useAuth();

  const urlState = useMemo(
    () => parseWorkspaceUrlState(searchParams, user),
    [searchParams, user]
  );

  const [searchInput, setSearchInput] = useState(urlState.filters.search);
  const [visibleColumns, setVisibleColumns] = useState<TableColumnKey[]>(
    DEFAULT_ANALYST_COLUMNS
  );
  const [inboxVisibleIds, setInboxVisibleIds] = useState<number[]>([]);
  const [infoBanner, setInfoBanner] = useState<string | null>(null);

  const [metadata, setMetadata] = useState<MetadataResponse | null>(null);
  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [deliveriesPage, setDeliveriesPage] =
    useState<PaginatedDeliveriesResponse | null>(null);

  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadingList, setLoadingList] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [commandOpen, setCommandOpen] = useState(false);
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const currentPathWithSearch = useMemo(() => {
    const qs = searchParams.toString();
    return qs ? `/?${qs}` : "/";
  }, [searchParams]);

  const navigateUrlState = useCallback(
    (
      updater: (current: WorkspaceUrlState) => WorkspaceUrlState,
      historyMode: "push" | "replace" = "replace"
    ) => {
      const baseRefParam =
        urlState.refDateParam ??
        formatRefDateForUrl(referenceMode, referenceDate);
      const nextState = updater({
        ...urlState,
        refDateParam: baseRefParam,
        notice: null,
      });
      const nextUrl = serializeWorkspaceUrl(nextState);
      if (nextUrl === currentPathWithSearch) {
        return;
      }
      if (historyMode === "push") {
        router.push(nextUrl, { scroll: false });
      } else {
        router.replace(nextUrl, { scroll: false });
      }
    },
    [urlState, referenceMode, referenceDate, currentPathWithSearch, router]
  );

  useEffect(() => {
    applyReferenceParam(urlState.refDateParam);
  }, [urlState.refDateParam, applyReferenceParam]);

  useEffect(() => {
    setSearchInput(urlState.filters.search);
  }, [urlState.filters.search]);

  useEffect(() => {
    if (isHydrated && (!user || !token)) {
      router.replace(buildLoginRedirectUrl(currentPathWithSearch));
    }
  }, [isHydrated, user, token, currentPathWithSearch, router]);

  useEffect(() => {
    if (!isHydrated || !user || !token) {
      return;
    }
    if (urlState.notice === "restricted_delivery") {
      setInfoBanner(
        "A entrega acessada no link não pertence à carteira atual. Exibindo suas entregas disponíveis."
      );
      const cleanState: WorkspaceUrlState = { ...urlState, notice: null };
      router.replace(serializeWorkspaceUrl(cleanState), { scroll: false });
      return;
    }
    const canonicalUrl = serializeWorkspaceUrl(urlState);
    if (canonicalUrl !== currentPathWithSearch) {
      router.replace(canonicalUrl, { scroll: false });
    }
  }, [isHydrated, user, token, urlState, currentPathWithSearch, router]);

  useEffect(() => {
    if (!user) {
      return;
    }
    const defaults =
      user.role === "analyst"
        ? DEFAULT_ANALYST_COLUMNS
        : DEFAULT_CLIENT_COLUMNS;
    try {
      const saved = window.localStorage.getItem(
        `${COLUMNS_STORAGE_PREFIX}${user.role}`
      );
      if (saved) {
        const parsed = JSON.parse(saved) as TableColumnKey[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setVisibleColumns(parsed);
          return;
        }
      }
    } catch {
      void 0;
    }
    setVisibleColumns(defaults);
  }, [user]);

  useEffect(() => {
    if (searchInput === urlState.filters.search) {
      return;
    }
    const timer = window.setTimeout(() => {
      navigateUrlState(
        (curr) => ({
          ...curr,
          filters: { ...curr.filters, search: searchInput },
          page: 1,
        }),
        "replace"
      );
    }, 240);
    return () => window.clearTimeout(timer);
  }, [searchInput, urlState.filters.search, navigateUrlState]);

  useEffect(() => {
    const handleGlobalShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleGlobalShortcut);
    return () => window.removeEventListener("keydown", handleGlobalShortcut);
  }, []);

  useEffect(() => {
    if (!token || !user) {
      return;
    }
    let active = true;
    void api.getMetadata(token).then((res) => {
      if (!active) return;
      if (!res.ok) {
        if (res.status === 401) {
          logout();
          router.replace(buildLoginRedirectUrl(currentPathWithSearch));
        }
        return;
      }
      setMetadata(res.data);
    });
    return () => {
      active = false;
    };
  }, [token, user, logout, router, currentPathWithSearch]);

  const resolvedAssigneeId = useMemo(
    () => resolveAssigneeFilterId(urlState.filters.assigneeId, user),
    [urlState.filters.assigneeId, user]
  );

  const isUnassignedSquadFilter =
    user?.role === "analyst" && urlState.filters.squadId === "none";
  const numericSquadFilter =
    user?.role === "analyst" &&
    urlState.filters.squadId &&
    urlState.filters.squadId !== "none"
      ? Number(urlState.filters.squadId)
      : undefined;

  useEffect(() => {
    if (!token || !user) {
      return;
    }
    let active = true;
    setLoadingSummary(true);

    const applyScopeToSummary = urlState.view !== "inbox";

    void api
      .getDashboardSummary(token, {
        reference_date: referenceDate,
        client_id:
          applyScopeToSummary &&
          user.role === "analyst" &&
          urlState.filters.clientId
            ? Number(urlState.filters.clientId)
            : undefined,
        squad_id: applyScopeToSummary ? numericSquadFilter : undefined,
        unassigned_squad_only: applyScopeToSummary
          ? isUnassignedSquadFilter
          : undefined,
        assignee_id: applyScopeToSummary ? resolvedAssigneeId : undefined,
        delivery_type: applyScopeToSummary
          ? urlState.filters.deliveryType || undefined
          : undefined,
        status: applyScopeToSummary
          ? urlState.filters.status || undefined
          : undefined,
        requested_month: applyScopeToSummary
          ? urlState.filters.requestedMonth || undefined
          : undefined,
        quality_flag:
          applyScopeToSummary && user.role === "analyst"
            ? urlState.filters.qualityFlag || undefined
            : undefined,
        search: applyScopeToSummary
          ? urlState.filters.search.trim() || undefined
          : undefined,
      })
      .then((res) => {
        if (!active) return;
        setLoadingSummary(false);
        if (!res.ok) {
          if (res.status === 401) {
            logout();
            router.replace(buildLoginRedirectUrl(currentPathWithSearch));
            return;
          }
          setErrorMessage(res.error);
          return;
        }
        setSummary(res.data);
      });

    return () => {
      active = false;
    };
  }, [
    token,
    user,
    referenceDate,
    urlState.view,
    urlState.filters.clientId,
    numericSquadFilter,
    isUnassignedSquadFilter,
    resolvedAssigneeId,
    urlState.filters.deliveryType,
    urlState.filters.status,
    urlState.filters.requestedMonth,
    urlState.filters.qualityFlag,
    urlState.filters.search,
    refreshTick,
    logout,
    router,
    currentPathWithSearch,
  ]);

  useEffect(() => {
    if (!token || !user || urlState.view !== "deliveries") {
      return;
    }
    let active = true;
    setLoadingList(true);
    setErrorMessage(null);

    const effectivePageSize =
      urlState.layout === "board" ? 150 : urlState.pageSize;
    const effectivePage = urlState.layout === "board" ? 1 : urlState.page;
    const qf = urlState.filters.quickFilter;

    void api
      .listDeliveries(token, {
        page: effectivePage,
        page_size: effectivePageSize,
        search: urlState.filters.search.trim() || undefined,
        client_id:
          user.role === "analyst" && urlState.filters.clientId
            ? Number(urlState.filters.clientId)
            : undefined,
        squad_id: numericSquadFilter,
        unassigned_squad_only: isUnassignedSquadFilter,
        assignee_id: resolvedAssigneeId,
        delivery_type: urlState.filters.deliveryType || undefined,
        status: urlState.filters.status || undefined,
        requested_month: urlState.filters.requestedMonth || undefined,
        open_only: qf === "open",
        overdue_only: qf === "overdue",
        on_track_only: qf === "on_track",
        delivered_late_only: qf === "delivered_late",
        delivered_on_time_only: qf === "delivered_on_time",
        awaiting_client_only: qf === "awaiting_client",
        needs_reassignment_only: qf === "needs_reassignment",
        has_quality_flags: qf === "has_quality_flags",
        quality_flag:
          user.role === "analyst"
            ? urlState.filters.qualityFlag || undefined
            : undefined,
        sort_by: urlState.sortBy,
        sort_dir: urlState.sortDir,
        reference_date: referenceDate,
      })
      .then((res) => {
        if (!active) return;
        setLoadingList(false);
        if (!res.ok) {
          if (res.status === 401) {
            logout();
            router.replace(buildLoginRedirectUrl(currentPathWithSearch));
            return;
          }
          setErrorMessage(res.error);
          return;
        }
        setDeliveriesPage(res.data);
        if (
          urlState.layout === "table" &&
          res.data.total_pages > 0 &&
          urlState.page > res.data.total_pages
        ) {
          navigateUrlState(
            (curr) => ({ ...curr, page: res.data.total_pages }),
            "replace"
          );
        }
      });

    return () => {
      active = false;
    };
  }, [
    token,
    user,
    urlState.view,
    urlState.layout,
    urlState.page,
    urlState.pageSize,
    urlState.filters.search,
    urlState.filters.clientId,
    numericSquadFilter,
    isUnassignedSquadFilter,
    resolvedAssigneeId,
    urlState.filters.deliveryType,
    urlState.filters.status,
    urlState.filters.requestedMonth,
    urlState.filters.qualityFlag,
    urlState.filters.quickFilter,
    urlState.sortBy,
    urlState.sortDir,
    referenceDate,
    refreshTick,
    logout,
    router,
    currentPathWithSearch,
    navigateUrlState,
  ]);

  const handleSelectView = useCallback(
    (nextView: WorkspaceView) => {
      navigateUrlState(
        (curr) => ({
          ...curr,
          view: nextView,
          deliveryId: null,
          fromView: null,
        }),
        "push"
      );
    },
    [navigateUrlState]
  );

  const handleFilterChange = useCallback(
    (patch: Partial<FilterValues>) => {
      if (patch.search !== undefined) {
        setSearchInput(patch.search);
        const restPatch = { ...patch };
        delete restPatch.search;
        if (Object.keys(restPatch).length === 0) {
          return;
        }
        navigateUrlState(
          (curr) => ({
            ...curr,
            filters: { ...curr.filters, ...restPatch, search: patch.search! },
            page: 1,
          }),
          "replace"
        );
        return;
      }

      navigateUrlState(
        (curr) => ({
          ...curr,
          filters: { ...curr.filters, ...patch },
          page: 1,
        }),
        "replace"
      );
    },
    [navigateUrlState]
  );

  const handleResetFilters = useCallback(() => {
    setSearchInput("");
    navigateUrlState(
      (curr) => ({
        ...curr,
        filters: INITIAL_FILTERS,
        page: 1,
        fromView: null,
      }),
      "replace"
    );
  }, [navigateUrlState]);

  const handleQuickFilterSelect = useCallback(
    (qf: QuickFilterKey) => {
      navigateUrlState(
        (curr) => ({
          ...curr,
          filters: {
            ...curr.filters,
            quickFilter: qf,
            status: qf !== "all" ? "" : curr.filters.status,
          },
          page: 1,
        }),
        "replace"
      );
    },
    [navigateUrlState]
  );

  const handleStatusFromPulse = useCallback(
    (nextStatus: string) => {
      navigateUrlState(
        (curr) => ({
          ...curr,
          filters: {
            ...curr.filters,
            quickFilter: "all",
            status: nextStatus,
          },
          page: 1,
        }),
        "replace"
      );
    },
    [navigateUrlState]
  );

  const handleChangeLayoutMode = useCallback(
    (mode: DeliveriesLayoutMode) => {
      navigateUrlState(
        (curr) => ({
          ...curr,
          layout: mode,
          page: 1,
        }),
        "replace"
      );
    },
    [navigateUrlState]
  );

  const handleToggleColumn = useCallback(
    (col: TableColumnKey) => {
      if (!user) return;
      setVisibleColumns((prev) => {
        const next = prev.includes(col)
          ? prev.filter((item) => item !== col)
          : [...prev, col];
        try {
          window.localStorage.setItem(
            `${COLUMNS_STORAGE_PREFIX}${user.role}`,
            JSON.stringify(next)
          );
        } catch {
          void 0;
        }
        return next;
      });
    },
    [user]
  );

  const handleChangeSort = useCallback(
    (field: DeliverySortBy) => {
      navigateUrlState((curr) => {
        if (field === "priority") {
          return { ...curr, sortBy: "priority", sortDir: "asc", page: 1 };
        }
        if (curr.sortBy === field) {
          return {
            ...curr,
            sortDir: curr.sortDir === "asc" ? "desc" : "asc",
            page: 1,
          };
        }
        return { ...curr, sortBy: field, sortDir: "asc", page: 1 };
      }, "replace");
    },
    [navigateUrlState]
  );

  const handleOpenDeliveryDrawer = useCallback(
    (id: number) => {
      const wasClosed = urlState.deliveryId === null;
      navigateUrlState(
        (curr) => ({ ...curr, deliveryId: id }),
        wasClosed ? "push" : "replace"
      );
    },
    [urlState.deliveryId, navigateUrlState]
  );

  const handleCloseDeliveryDrawer = useCallback(() => {
    navigateUrlState((curr) => ({ ...curr, deliveryId: null }), "replace");
  }, [navigateUrlState]);

  const handleUnavailableDrawerDelivery = useCallback(
    (reason: "restricted" | "missing") => {
      setInfoBanner(
        reason === "restricted"
          ? "A entrega acessada no link não pertence à carteira atual. Exibindo suas entregas disponíveis."
          : "A entrega solicitada não foi encontrada."
      );
      navigateUrlState((curr) => ({ ...curr, deliveryId: null }), "replace");
    },
    [navigateUrlState]
  );

  const handleInboxSectionChange = useCallback(
    (section: InboxSectionKey | null) => {
      navigateUrlState(
        (curr) => ({ ...curr, inboxSection: section }),
        "replace"
      );
    },
    [navigateUrlState]
  );

  const handleJumpFromInsights = useCallback(
    (target: InsightJumpTarget) => {
      navigateUrlState(
        (curr) => ({
          ...curr,
          view: "deliveries",
          fromView: "insights",
          page: 1,
          deliveryId: null,
          sortBy: target.sortBy ?? "priority",
          sortDir: target.sortDir ?? "asc",
          filters: {
            ...curr.filters,
            ...target.filters,
            quickFilter: target.filters.quickFilter ?? "all",
          },
        }),
        "push"
      );
    },
    [navigateUrlState]
  );

  const orderedVisibleIds = useMemo(() => {
    if (urlState.view === "inbox") {
      return inboxVisibleIds;
    }
    return (deliveriesPage?.items || []).map((item) => item.id);
  }, [urlState.view, inboxVisibleIds, deliveriesPage]);

  const returnHrefWithoutDrawer = useMemo(
    () =>
      serializeWorkspaceUrl({
        ...urlState,
        deliveryId: null,
        notice: null,
        refDateParam:
          urlState.refDateParam ??
          formatRefDateForUrl(referenceMode, referenceDate),
      }),
    [urlState, referenceMode, referenceDate]
  );

  const effectiveRefDateParam = useMemo(
    () =>
      urlState.refDateParam ??
      formatRefDateForUrl(referenceMode, referenceDate),
    [urlState.refDateParam, referenceMode, referenceDate]
  );

  if (!isHydrated || !user || !token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F8F9]">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#E5E8EC] border-t-[#1649FF]" />
      </div>
    );
  }

  const isAnalyst = user.role === "analyst";
  const activeView = urlState.view;

  const actionCount = summary
    ? isAnalyst
      ? summary.needs_reassignment + summary.currently_overdue
      : summary.awaiting_client_action
    : 0;

  const pageHeading =
    activeView === "inbox"
      ? isAnalyst
        ? "Fila de Ação"
        : "Para Aprovar"
      : activeView === "insights"
        ? isAnalyst
          ? "Indicadores & Qualidade"
          : "Resumo da Conta"
        : isAnalyst
          ? "Entregas"
          : `Entregas · ${user.client_name || "Portal do Cliente"}`;

  const pageSubtitle =
    activeView === "inbox"
      ? isAnalyst
        ? "Pendências imediatas: demandas sem responsável ativo, pedidos de ajuste e prazos vencidos."
        : "Planejamentos e entregáveis finais que aguardam sua validação."
      : activeView === "insights"
        ? isAnalyst
          ? "Desempenho de prazos, tempo de ciclo, carga por squad e rastreabilidade da base histórica."
          : "Evolução mensal das entregas, pontualidade e distribuição por tipo de serviço."
        : isAnalyst
          ? "Acompanhamento unificado de prazos, aprovações e alocação dos clientes da Conversion."
          : "Acompanhe cada etapa das suas entregas de SEO e aprove pautas e arquivos em um só lugar.";

  const filtersWithLiveSearch: FilterValues = {
    ...urlState.filters,
    search: searchInput,
  };

  return (
    <AppShell
      activeView={activeView}
      onSelectView={handleSelectView}
      actionCount={actionCount}
      onOpenCommandPalette={() => setCommandOpen(true)}
      onOpenNewDelivery={
        isAnalyst ? () => setNewModalOpen(true) : undefined
      }
    >
      <main className="mx-auto w-full max-w-[1380px] space-y-5 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            {activeView === "deliveries" && urlState.fromView === "insights" && (
              <button
                type="button"
                onClick={() =>
                  navigateUrlState(
                    (curr) => ({
                      ...curr,
                      view: "insights",
                      fromView: null,
                      deliveryId: null,
                    }),
                    "push"
                  )
                }
                className="mb-1.5 inline-flex items-center gap-1 text-xs font-medium text-[#1649FF] hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>
                  {isAnalyst
                    ? "Voltar para Indicadores & BI"
                    : "Voltar para Resumo da Conta"}
                </span>
              </button>
            )}
            <h1 className="font-display text-xl font-semibold text-[#23292E] sm:text-2xl">
              {pageHeading}
            </h1>
            <p className="mt-0.5 text-xs text-[#687082] sm:text-[13px]">
              {pageSubtitle}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="pressable hidden h-8.5 items-center gap-2 rounded-[8px] border border-[#E5E8EC] bg-white px-3 text-xs text-[#687082] hover:border-[#CFD5DE] hover:text-[#23292E] sm:inline-flex"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Busca rápida</span>
              <kbd className="rounded border border-[#E5E8EC] bg-[#F6F8F9] px-1.5 py-0.5 text-[10px]">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setRefreshTick((prev) => prev + 1)}
              title="Atualizar dados"
              aria-label="Atualizar dados"
              className="pressable inline-flex h-8.5 w-8.5 items-center justify-center rounded-[8px] border border-[#E5E8EC] bg-white text-[#404555] hover:bg-[#F9FAFB]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>

            {isAnalyst && (
              <button
                type="button"
                onClick={() => setNewModalOpen(true)}
                className="pressable inline-flex h-8.5 items-center gap-1.5 rounded-[8px] bg-[#1649FF] px-3.5 text-xs font-semibold text-white hover:bg-[#123CE0]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Nova entrega</span>
              </button>
            )}
          </div>
        </div>

        {infoBanner && (
          <div className="flex items-center justify-between gap-3 rounded-[8px] border border-[#CDD9FF] bg-[#EEF2FF]/75 px-4 py-2.5 text-xs text-[#23292E]">
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 shrink-0 text-[#1649FF]" />
              <span>{infoBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setInfoBanner(null)}
              aria-label="Fechar aviso"
              className="rounded p-1 text-[#687082] hover:bg-white/60 hover:text-[#23292E]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {errorMessage && (
          <div className="flex items-start gap-2 rounded-[8px] border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
            <span>{errorMessage}</span>
          </div>
        )}

        {activeView === "deliveries" && (
          <>
            <KpiCards
              role={user.role}
              summary={summary}
              loading={loadingSummary}
              activeQuickFilter={urlState.filters.quickFilter}
              activeStatusFilter={urlState.filters.status}
              onSelectQuickFilter={handleQuickFilterSelect}
              onSelectStatusFilter={handleStatusFromPulse}
            />

            <DeliveryFilters
              role={user.role}
              currentAssigneeId={user.assignee_id}
              metadata={metadata}
              values={filtersWithLiveSearch}
              layoutMode={urlState.layout}
              visibleColumns={visibleColumns}
              onChange={handleFilterChange}
              onReset={handleResetFilters}
              onChangeLayoutMode={handleChangeLayoutMode}
              onToggleColumn={handleToggleColumn}
            />

            {urlState.layout === "table" ? (
              <DeliveryTable
                role={user.role}
                token={token}
                data={deliveriesPage}
                loading={loadingList}
                assignees={metadata?.assignees || []}
                selectedDeliveryId={urlState.deliveryId}
                visibleColumns={visibleColumns}
                sortBy={urlState.sortBy}
                sortDir={urlState.sortDir}
                pageSize={urlState.pageSize}
                onChangeSort={handleChangeSort}
                onChangePage={(nextPage) =>
                  navigateUrlState(
                    (curr) => ({ ...curr, page: nextPage }),
                    "replace"
                  )
                }
                onChangePageSize={(nextSize) => {
                  const validSize: 25 | 50 | 100 =
                    nextSize === 50 || nextSize === 100 ? nextSize : 25;
                  navigateUrlState(
                    (curr) => ({ ...curr, pageSize: validSize, page: 1 }),
                    "replace"
                  );
                }}
                onSelectDelivery={handleOpenDeliveryDrawer}
                onBulkUpdated={() => setRefreshTick((prev) => prev + 1)}
              />
            ) : (
              <KanbanBoard
                role={user.role}
                items={deliveriesPage?.items || []}
                loading={loadingList}
                selectedDeliveryId={urlState.deliveryId}
                onSelectDelivery={handleOpenDeliveryDrawer}
              />
            )}
          </>
        )}

        {activeView === "inbox" && (
          <ActionInboxView
            role={user.role}
            token={token}
            referenceDate={referenceDate}
            assignees={metadata?.assignees || []}
            selectedDeliveryId={urlState.deliveryId}
            activeSection={urlState.inboxSection}
            refreshTick={refreshTick}
            onSelectDelivery={handleOpenDeliveryDrawer}
            onChangeSection={handleInboxSectionChange}
            onVisibleIdsChange={setInboxVisibleIds}
            onMutated={() => setRefreshTick((prev) => prev + 1)}
          />
        )}

        {activeView === "insights" && (
          <InsightsView
            role={user.role}
            summary={summary}
            metadata={metadata}
            activeFilters={filtersWithLiveSearch}
            loading={loadingSummary}
            onChangeScopeFilter={handleFilterChange}
            onResetScopeFilters={handleResetFilters}
            onJumpToDeliveries={handleJumpFromInsights}
          />
        )}
      </main>

      <DeliveryDrawer
        deliveryId={urlState.deliveryId}
        orderedIds={orderedVisibleIds}
        role={user.role}
        token={token}
        referenceDate={referenceDate}
        refDateParam={effectiveRefDateParam}
        returnHref={returnHrefWithoutDrawer}
        metadata={metadata}
        onClose={handleCloseDeliveryDrawer}
        onSelectDelivery={handleOpenDeliveryDrawer}
        onDeliveryMutated={() => setRefreshTick((prev) => prev + 1)}
        onUnavailableDelivery={handleUnavailableDrawerDelivery}
      />

      <CommandPalette
        isOpen={commandOpen}
        token={token}
        role={user.role}
        referenceDate={referenceDate}
        onClose={() => setCommandOpen(false)}
        onSelectDelivery={handleOpenDeliveryDrawer}
        onNavigateView={handleSelectView}
        onChangeLayoutMode={(mode) =>
          navigateUrlState(
            (curr) => ({
              ...curr,
              view: "deliveries",
              layout: mode,
              page: 1,
            }),
            "push"
          )
        }
        onApplyQuickFilter={(filter) =>
          navigateUrlState(
            (curr) => ({
              ...curr,
              view: "deliveries",
              page: 1,
              filters: {
                ...curr.filters,
                quickFilter: filter,
                status: filter !== "all" ? "" : curr.filters.status,
              },
            }),
            "push"
          )
        }
        onOpenNewDelivery={
          isAnalyst ? () => setNewModalOpen(true) : undefined
        }
      />

      {isAnalyst && (
        <NewDeliveryModal
          isOpen={newModalOpen}
          token={token}
          referenceDate={referenceDate}
          metadata={metadata}
          onClose={() => setNewModalOpen(false)}
          onCreated={(created) => {
            setNewModalOpen(false);
            setRefreshTick((prev) => prev + 1);
            handleOpenDeliveryDrawer(created.id);
          }}
        />
      )}
    </AppShell>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F6F8F9]">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#E5E8EC] border-t-[#1649FF]" />
        </div>
      }
    >
      <WorkspaceScreen />
    </Suspense>
  );
}
