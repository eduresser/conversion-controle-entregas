"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Plus, RefreshCw, Search } from "lucide-react";
import { ActionInboxView } from "@/components/ActionInboxView";
import { AppShell } from "@/components/AppShell";
import { CommandPalette } from "@/components/CommandPalette";
import { DeliveryDrawer } from "@/components/DeliveryDrawer";
import { DeliveryFilters, type FilterValues } from "@/components/DeliveryFilters";
import { DeliveryTable } from "@/components/DeliveryTable";
import { InsightsView } from "@/components/InsightsView";
import { KanbanBoard } from "@/components/KanbanBoard";
import { KpiCards } from "@/components/KpiCards";
import { NewDeliveryModal } from "@/components/NewDeliveryModal";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type {
  DashboardSummaryResponse,
  DeliveriesLayoutMode,
  DeliverySortBy,
  MetadataResponse,
  PaginatedDeliveriesResponse,
  QuickFilterKey,
  SortDirection,
  TableColumnKey,
  WorkspaceView,
} from "@/lib/types";

const INITIAL_FILTERS: FilterValues = {
  search: "",
  clientId: "",
  squadId: "",
  assigneeId: "",
  deliveryType: "",
  status: "",
  quickFilter: "all",
};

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

function parseViewParam(raw: string | null): WorkspaceView {
  if (raw === "inbox" || raw === "insights") {
    return raw;
  }
  return "deliveries";
}

function WorkspaceScreen() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, token, isHydrated, referenceDate, logout } = useAuth();

  const [activeView, setActiveView] = useState<WorkspaceView>(() =>
    parseViewParam(searchParams.get("view"))
  );
  const [layoutMode, setLayoutMode] = useState<DeliveriesLayoutMode>("table");
  const [filters, setFilters] = useState<FilterValues>(INITIAL_FILTERS);
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sortBy, setSortBy] = useState<DeliverySortBy>("priority");
  const [sortDir, setSortDir] = useState<SortDirection>("asc");
  const [visibleColumns, setVisibleColumns] = useState<TableColumnKey[]>(
    DEFAULT_ANALYST_COLUMNS
  );

  const [metadata, setMetadata] = useState<MetadataResponse | null>(null);
  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [deliveriesPage, setDeliveriesPage] =
    useState<PaginatedDeliveriesResponse | null>(null);

  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadingList, setLoadingList] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [drawerDeliveryId, setDrawerDeliveryId] = useState<number | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    setActiveView(parseViewParam(searchParams.get("view")));
  }, [searchParams]);

  useEffect(() => {
    if (isHydrated && (!user || !token)) {
      router.replace("/login");
    }
  }, [isHydrated, user, token, router]);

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
    setFilters(INITIAL_FILTERS);
    setPage(1);
    setDrawerDeliveryId(null);
  }, [user?.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(filters.search);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [filters.search]);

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
          router.replace("/login");
        }
        return;
      }
      setMetadata(res.data);
    });
    return () => {
      active = false;
    };
  }, [token, user, logout, router]);

  useEffect(() => {
    if (!token || !user) {
      return;
    }
    let active = true;
    setLoadingSummary(true);

    void api
      .getDashboardSummary(token, {
        reference_date: referenceDate,
        client_id:
          user.role === "analyst" && filters.clientId
            ? Number(filters.clientId)
            : undefined,
        squad_id:
          user.role === "analyst" && filters.squadId
            ? Number(filters.squadId)
            : undefined,
        assignee_id:
          user.role === "analyst" && filters.assigneeId
            ? Number(filters.assigneeId)
            : undefined,
        delivery_type: filters.deliveryType || undefined,
        status: filters.status || undefined,
        search: debouncedSearch || undefined,
      })
      .then((res) => {
        if (!active) return;
        setLoadingSummary(false);
        if (!res.ok) {
          if (res.status === 401) {
            logout();
            router.replace("/login");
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
    filters.clientId,
    filters.squadId,
    filters.assigneeId,
    filters.deliveryType,
    filters.status,
    debouncedSearch,
    refreshTick,
    logout,
    router,
  ]);

  useEffect(() => {
    if (!token || !user || activeView !== "deliveries") {
      return;
    }
    let active = true;
    setLoadingList(true);
    setErrorMessage(null);

    const effectivePageSize = layoutMode === "board" ? 150 : pageSize;
    const effectivePage = layoutMode === "board" ? 1 : page;

    void api
      .listDeliveries(token, {
        page: effectivePage,
        page_size: effectivePageSize,
        search: debouncedSearch || undefined,
        client_id:
          user.role === "analyst" && filters.clientId
            ? Number(filters.clientId)
            : undefined,
        squad_id:
          user.role === "analyst" && filters.squadId
            ? Number(filters.squadId)
            : undefined,
        assignee_id:
          user.role === "analyst" && filters.assigneeId
            ? Number(filters.assigneeId)
            : undefined,
        delivery_type: filters.deliveryType || undefined,
        status: filters.status || undefined,
        overdue_only: filters.quickFilter === "overdue",
        delivered_late_only: filters.quickFilter === "delivered_late",
        awaiting_client_only: filters.quickFilter === "awaiting_client",
        needs_reassignment_only: filters.quickFilter === "needs_reassignment",
        has_quality_flags: filters.quickFilter === "has_quality_flags",
        sort_by: sortBy,
        sort_dir: sortDir,
        reference_date: referenceDate,
      })
      .then((res) => {
        if (!active) return;
        setLoadingList(false);
        if (!res.ok) {
          if (res.status === 401) {
            logout();
            router.replace("/login");
            return;
          }
          setErrorMessage(res.error);
          return;
        }
        setDeliveriesPage(res.data);
      });

    return () => {
      active = false;
    };
  }, [
    token,
    user,
    activeView,
    layoutMode,
    page,
    pageSize,
    debouncedSearch,
    filters.clientId,
    filters.squadId,
    filters.assigneeId,
    filters.deliveryType,
    filters.status,
    filters.quickFilter,
    sortBy,
    sortDir,
    referenceDate,
    refreshTick,
    logout,
    router,
  ]);

  const handleSelectView = useCallback(
    (nextView: WorkspaceView) => {
      setActiveView(nextView);
      const url = nextView === "deliveries" ? "/" : `/?view=${nextView}`;
      window.history.replaceState(null, "", url);
    },
    []
  );

  const handleFilterChange = useCallback((patch: Partial<FilterValues>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setPage(1);
  }, []);

  const handleQuickFilterSelect = useCallback((qf: QuickFilterKey) => {
    setFilters((prev) => ({
      ...prev,
      quickFilter: qf,
      status: qf !== "all" ? "" : prev.status,
    }));
    setPage(1);
  }, []);

  const handleStatusFromPulse = useCallback((nextStatus: string) => {
    setFilters((prev) => ({
      ...prev,
      quickFilter: "all",
      status: nextStatus,
    }));
    setPage(1);
  }, []);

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
      if (field === "priority") {
        setSortBy("priority");
        setSortDir("asc");
        setPage(1);
        return;
      }
      if (sortBy === field) {
        setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
      } else {
        setSortBy(field);
        setSortDir("asc");
      }
      setPage(1);
    },
    [sortBy]
  );

  const orderedVisibleIds = useMemo(
    () => (deliveriesPage?.items || []).map((item) => item.id),
    [deliveriesPage]
  );

  if (!isHydrated || !user || !token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F8F9]">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#E5E8EC] border-t-[#1649FF]" />
      </div>
    );
  }

  const isAnalyst = user.role === "analyst";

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
              activeQuickFilter={filters.quickFilter}
              activeStatusFilter={filters.status}
              onSelectQuickFilter={handleQuickFilterSelect}
              onSelectStatusFilter={handleStatusFromPulse}
            />

            <DeliveryFilters
              role={user.role}
              currentAssigneeId={user.assignee_id}
              metadata={metadata}
              values={filters}
              layoutMode={layoutMode}
              visibleColumns={visibleColumns}
              onChange={handleFilterChange}
              onReset={() => {
                setFilters(INITIAL_FILTERS);
                setPage(1);
              }}
              onChangeLayoutMode={setLayoutMode}
              onToggleColumn={handleToggleColumn}
            />

            {layoutMode === "table" ? (
              <DeliveryTable
                role={user.role}
                token={token}
                data={deliveriesPage}
                loading={loadingList}
                assignees={metadata?.assignees || []}
                selectedDeliveryId={drawerDeliveryId}
                visibleColumns={visibleColumns}
                sortBy={sortBy}
                sortDir={sortDir}
                pageSize={pageSize}
                onChangeSort={handleChangeSort}
                onChangePage={(nextPage) => setPage(nextPage)}
                onChangePageSize={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(1);
                }}
                onSelectDelivery={(id) => setDrawerDeliveryId(id)}
                onBulkUpdated={() => setRefreshTick((prev) => prev + 1)}
              />
            ) : (
              <KanbanBoard
                role={user.role}
                token={token}
                referenceDate={referenceDate}
                items={deliveriesPage?.items || []}
                loading={loadingList}
                selectedDeliveryId={drawerDeliveryId}
                onSelectDelivery={(id) => setDrawerDeliveryId(id)}
                onBoardUpdated={() => setRefreshTick((prev) => prev + 1)}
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
            refreshTick={refreshTick}
            onSelectDelivery={(id) => setDrawerDeliveryId(id)}
            onMutated={() => setRefreshTick((prev) => prev + 1)}
          />
        )}

        {activeView === "insights" && (
          <InsightsView
            role={user.role}
            summary={summary}
            metadata={metadata}
            loading={loadingSummary}
            onJumpToFilter={(patch) => {
              setFilters({
                ...INITIAL_FILTERS,
                ...patch,
                quickFilter: patch.quickFilter || "all",
              });
              setPage(1);
              handleSelectView("deliveries");
            }}
          />
        )}
      </main>

      <DeliveryDrawer
        deliveryId={drawerDeliveryId}
        orderedIds={orderedVisibleIds}
        role={user.role}
        token={token}
        referenceDate={referenceDate}
        metadata={metadata}
        onClose={() => setDrawerDeliveryId(null)}
        onSelectDelivery={(id) => setDrawerDeliveryId(id)}
        onDeliveryMutated={() => setRefreshTick((prev) => prev + 1)}
      />

      <CommandPalette
        isOpen={commandOpen}
        token={token}
        role={user.role}
        referenceDate={referenceDate}
        onClose={() => setCommandOpen(false)}
        onSelectDelivery={(id) => setDrawerDeliveryId(id)}
        onNavigateView={handleSelectView}
        onChangeLayoutMode={setLayoutMode}
        onApplyQuickFilter={handleQuickFilterSelect}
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
            setDrawerDeliveryId(created.id);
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
