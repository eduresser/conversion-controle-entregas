"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Inbox, Plus, RefreshCw } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import {
  DeliveryFilters,
  type FilterValues,
} from "@/components/DeliveryFilters";
import { DeliveryTable } from "@/components/DeliveryTable";
import { KpiCards } from "@/components/KpiCards";
import { NewDeliveryModal } from "@/components/NewDeliveryModal";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type {
  ClientOption,
  DashboardSummaryResponse,
  DeliveryDetail,
  MetadataResponse,
  PaginatedDeliveriesResponse,
  QuickFilterKey,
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

export default function DashboardPage() {
  const router = useRouter();
  const { user, token, isHydrated, referenceDate, logout } = useAuth();

  const [metadata, setMetadata] = useState<MetadataResponse | null>(null);
  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [deliveriesPage, setDeliveriesPage] =
    useState<PaginatedDeliveriesResponse | null>(null);

  const [filters, setFilters] = useState<FilterValues>(INITIAL_FILTERS);
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [page, setPage] = useState<number>(1);
  const [loadingSummary, setLoadingSummary] = useState<boolean>(true);
  const [loadingList, setLoadingList] = useState<boolean>(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [refreshTick, setRefreshTick] = useState<number>(0);

  useEffect(() => {
    if (isHydrated && (!token || !user)) {
      router.replace("/login");
    }
  }, [isHydrated, token, user, router]);

  useEffect(() => {
    setFilters(INITIAL_FILTERS);
    setDebouncedSearch("");
    setPage(1);
  }, [user?.id]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedSearch(filters.search.trim());
    }, 220);
    return () => window.clearTimeout(handle);
  }, [filters.search]);

  useEffect(() => {
    if (!token || !user) {
      return;
    }
    let active = true;

    async function loadMetadata() {
      if (!token) {
        return;
      }
      const res = await api.getMetadata(token);
      if (!active) {
        return;
      }
      if (res.ok) {
        setMetadata(res.data);
      } else if (res.status === 401) {
        logout();
        router.replace("/login");
      }
    }

    void loadMetadata();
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

    async function loadSummary() {
      if (!token) {
        return;
      }
      const selectedClientId =
        user?.role === "analyst" && filters.clientId
          ? Number(filters.clientId)
          : null;
      const res = await api.getDashboardSummary(token, {
        reference_date: referenceDate,
        client_id: selectedClientId,
      });
      if (!active) {
        return;
      }
      setLoadingSummary(false);
      if (res.ok) {
        setSummary(res.data);
        setErrorBanner(null);
      } else if (res.status === 401) {
        logout();
        router.replace("/login");
      } else {
        setErrorBanner(res.error);
      }
    }

    void loadSummary();
    return () => {
      active = false;
    };
  }, [
    token,
    user,
    referenceDate,
    filters.clientId,
    refreshTick,
    logout,
    router,
  ]);

  useEffect(() => {
    if (!token || !user) {
      return;
    }
    let active = true;
    setLoadingList(true);

    async function loadList() {
      if (!token) {
        return;
      }
      const res = await api.listDeliveries(token, {
        page,
        page_size: 20,
        search: debouncedSearch || undefined,
        client_id:
          user?.role === "analyst" && filters.clientId
            ? Number(filters.clientId)
            : undefined,
        squad_id:
          user?.role === "analyst" && filters.squadId
            ? Number(filters.squadId)
            : undefined,
        assignee_id:
          user?.role === "analyst" && filters.assigneeId
            ? Number(filters.assigneeId)
            : undefined,
        delivery_type: filters.deliveryType || undefined,
        status: filters.status || undefined,
        overdue_only: filters.quickFilter === "overdue",
        delivered_late_only: filters.quickFilter === "delivered_late",
        awaiting_client_only: filters.quickFilter === "awaiting_client",
        needs_reassignment_only: filters.quickFilter === "needs_reassignment",
        reference_date: referenceDate,
      });
      if (!active) {
        return;
      }
      setLoadingList(false);
      if (res.ok) {
        setDeliveriesPage(res.data);
        setErrorBanner(null);
      } else if (res.status === 401) {
        logout();
        router.replace("/login");
      } else {
        setErrorBanner(res.error);
      }
    }

    void loadList();
    return () => {
      active = false;
    };
  }, [
    token,
    user,
    page,
    debouncedSearch,
    filters.clientId,
    filters.squadId,
    filters.assigneeId,
    filters.deliveryType,
    filters.status,
    filters.quickFilter,
    referenceDate,
    refreshTick,
    logout,
    router,
  ]);

  const clientsById = useMemo<Record<number, ClientOption>>(() => {
    const map: Record<number, ClientOption> = {};
    for (const c of metadata?.clients ?? []) {
      map[c.id] = c;
    }
    return map;
  }, [metadata]);

  const handleFilterChange = useCallback((patch: Partial<FilterValues>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setPage(1);
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilters(INITIAL_FILTERS);
    setDebouncedSearch("");
    setPage(1);
  }, []);

  const handleSelectQuickFilter = useCallback((qf: QuickFilterKey) => {
    setFilters((prev) => ({ ...prev, status: "", quickFilter: qf }));
    setPage(1);
  }, []);

  const handleFilterStatusApproved = useCallback(() => {
    setFilters((prev) => ({
      ...prev,
      quickFilter: "all",
      status: prev.status === "approved" ? "" : "approved",
    }));
    setPage(1);
  }, []);

  const handleCreatedDelivery = (created: DeliveryDetail) => {
    setModalOpen(false);
    setRefreshTick((n) => n + 1);
    router.push(`/deliveries/${created.id}`);
  };

  if (!isHydrated || !user || !token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-xs font-medium text-slate-500">
          Carregando painel operacional...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <AppHeader />

      <main className="mx-auto max-w-[1440px] space-y-5 px-4 pt-6 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              {user.role === "analyst"
                ? "Gestão Operacional de Entregas"
                : `Minhas Entregas · ${user.client_name || "Portal do Cliente"}`}
            </h1>
            <p className="mt-0.5 text-xs text-slate-600">
              {user.role === "analyst"
                ? "Separação clara entre entregas em atraso agora e entregas concluídas fora do prazo, com rastreabilidade completa."
                : "Acompanhe prazos em tempo real e aprove planejamentos ou entregáveis finais sem troca de e-mails."}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRefreshTick((n) => n + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Atualizar
            </button>

            {user.role === "analyst" && (
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                Nova Entrega
              </button>
            )}
          </div>
        </div>

        {errorBanner && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
            {errorBanner}
          </div>
        )}

        {user.role === "client" &&
          summary &&
          summary.awaiting_client_action > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-200 bg-violet-50/75 px-4 py-3.5 shadow-2xs">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white">
                  <Inbox className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-violet-950">
                    Fila de Aprovação do Cliente
                  </p>
                  <p className="mt-0.5 text-xs text-violet-900">
                    Você tem{" "}
                    <strong className="font-bold tabular-nums">
                      {summary.awaiting_client_action}
                    </strong>{" "}
                    {summary.awaiting_client_action === 1
                      ? "entrega aguardando"
                      : "entregas aguardando"}{" "}
                    sua aprovação de planejamento ou entrega final.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleSelectQuickFilter(
                    filters.quickFilter === "awaiting_client"
                      ? "all"
                      : "awaiting_client"
                  )
                }
                className="rounded-lg bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-violet-700"
              >
                {filters.quickFilter === "awaiting_client"
                  ? "Mostrar todas as entregas"
                  : "Filtrar fila de aprovação"}
              </button>
            </div>
          )}

        <KpiCards
          summary={summary}
          loading={loadingSummary}
          role={user.role}
          activeQuickFilter={filters.quickFilter}
          onSelectQuickFilter={handleSelectQuickFilter}
          onFilterStatusApproved={handleFilterStatusApproved}
        />

        <DeliveryFilters
          role={user.role}
          metadata={metadata}
          filters={filters}
          onChange={handleFilterChange}
          onReset={handleResetFilters}
        />

        <DeliveryTable
          data={deliveriesPage}
          loading={loadingList}
          role={user.role}
          clientsById={clientsById}
          onPageChange={setPage}
        />
      </main>

      {user.role === "analyst" && (
        <NewDeliveryModal
          open={modalOpen}
          token={token}
          referenceDate={referenceDate}
          metadata={metadata}
          onClose={() => setModalOpen(false)}
          onCreated={handleCreatedDelivery}
        />
      )}
    </div>
  );
}
