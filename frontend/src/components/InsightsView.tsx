"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Database, Loader2, RotateCcw, X } from "lucide-react";
import { api } from "@/lib/api";
import {
  DELIVERY_TYPE_LABELS,
  QUALITY_FLAG_METADATA,
  STATUS_DOT_CLASSES,
  STATUS_LABELS,
  formatYearMonthPtBr,
} from "@/lib/labels";
import { mergeUniqueById, planWindowReload } from "@/lib/lazy-list";
import type {
  ClientSummaryItem,
  DashboardSummaryQuery,
  DashboardSummaryResponse,
  DeliverySortBy,
  MetadataResponse,
  SortDirection,
  UserRole,
} from "@/lib/types";
import { useInfiniteScroll } from "@/lib/use-infinite-scroll";
import type { FilterValues } from "@/lib/url-state";

const CLIENTS_BATCH_SIZE = 10;

export interface InsightJumpTarget {
  filters: Partial<FilterValues>;
  sortBy?: DeliverySortBy;
  sortDir?: SortDirection;
}

interface InsightsViewProps {
  role: UserRole;
  token: string;
  scopeQuery: DashboardSummaryQuery;
  refreshTick: number;
  summary: DashboardSummaryResponse | null;
  metadata: MetadataResponse | null;
  activeFilters: FilterValues;
  loading: boolean;
  onChangeScopeFilter: (patch: Partial<FilterValues>) => void;
  onResetScopeFilters: () => void;
  onJumpToDeliveries: (target: InsightJumpTarget) => void;
}

interface LazyClientsCardProps {
  token: string;
  scopeQuery: DashboardSummaryQuery;
  refreshTick: number;
  fallbackItems: ClientSummaryItem[];
  onJumpToDeliveries: (target: InsightJumpTarget) => void;
}

function LazyClientsCard({
  token,
  scopeQuery,
  refreshTick,
  fallbackItems,
  onJumpToDeliveries,
}: LazyClientsCardProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [items, setItems] = useState<ClientSummaryItem[]>(fallbackItems);
  const [total, setTotal] = useState<number>(fallbackItems.length);
  const [nextPage, setNextPage] = useState<number>(1);
  const [loadingInitial, setLoadingInitial] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const totalRef = useRef(total);
  totalRef.current = total;
  const nextPageRef = useRef(nextPage);
  nextPageRef.current = nextPage;
  const loadingMoreGuardRef = useRef(false);
  const cycleRef = useRef(0);
  const prevSignatureRef = useRef<string | null>(null);
  const prevRefreshTickRef = useRef<number>(refreshTick);

  const scopeSignature = useMemo(
    () => JSON.stringify(scopeQuery),
    [scopeQuery]
  );

  useEffect(() => {
    const isScopeChange = prevSignatureRef.current !== scopeSignature;
    const isSilentRefresh =
      !isScopeChange && prevRefreshTickRef.current !== refreshTick;

    prevSignatureRef.current = scopeSignature;
    prevRefreshTickRef.current = refreshTick;

    const cycleId = cycleRef.current + 1;
    cycleRef.current = cycleId;
    loadingMoreGuardRef.current = false;

    if (isScopeChange) {
      setLoadingInitial(true);
      setLoadingMore(false);
      if (scrollRef.current) {
        scrollRef.current.scrollTop = 0;
      }

      void api
        .listDashboardClients(token, {
          ...scopeQuery,
          page: 1,
          page_size: CLIENTS_BATCH_SIZE,
        })
        .then((res) => {
          if (cycleRef.current !== cycleId) {
            return;
          }
          setLoadingInitial(false);
          if (!res.ok) {
            return;
          }
          setItems(res.data.items);
          setTotal(res.data.total);
          setNextPage(2);
        });
      return;
    }

    if (isSilentRefresh) {
      const reloadSpecs = planWindowReload(
        itemsRef.current.length,
        CLIENTS_BATCH_SIZE,
        100
      );
      void Promise.all(
        reloadSpecs.map((spec) =>
          api.listDashboardClients(token, {
            ...scopeQuery,
            page: spec.page,
            page_size: spec.pageSize,
          })
        )
      ).then((responses) => {
        if (cycleRef.current !== cycleId) {
          return;
        }
        let combined: ClientSummaryItem[] = [];
        let latestTotal = totalRef.current;
        for (const res of responses) {
          if (!res.ok) {
            return;
          }
          latestTotal = res.data.total;
          combined = mergeUniqueById(combined, res.data.items, (c) => c.client_id);
        }
        const pagesCovered = Math.max(
          1,
          Math.ceil(combined.length / CLIENTS_BATCH_SIZE)
        );
        setItems(combined);
        setTotal(latestTotal);
        setNextPage(pagesCovered + 1);
      });
    }
  }, [scopeSignature, refreshTick, scopeQuery, token]);

  const loadMore = useCallback(async () => {
    if (
      loadingMoreGuardRef.current ||
      loadingInitial ||
      itemsRef.current.length >= totalRef.current
    ) {
      return;
    }

    const cycleAtStart = cycleRef.current;
    const pageToFetch = Math.max(
      nextPageRef.current,
      Math.floor(itemsRef.current.length / CLIENTS_BATCH_SIZE) + 1
    );
    loadingMoreGuardRef.current = true;
    setLoadingMore(true);

    const res = await api.listDashboardClients(token, {
      ...scopeQuery,
      page: pageToFetch,
      page_size: CLIENTS_BATCH_SIZE,
    });

    loadingMoreGuardRef.current = false;

    if (cycleRef.current !== cycleAtStart) {
      return;
    }
    setLoadingMore(false);
    if (!res.ok) {
      return;
    }

    setItems((prev) =>
      mergeUniqueById(prev, res.data.items, (c) => c.client_id)
    );
    setTotal(res.data.total);
    setNextPage(pageToFetch + 1);
  }, [loadingInitial, scopeQuery, token]);

  const hasMore = items.length < total;

  const sentinelRef = useInfiniteScroll({
    hasMore,
    loading: loadingInitial || loadingMore,
    onLoadMore: loadMore,
    rootRef: scrollRef,
    rootMargin: "140px",
  });

  const stickyHeaderClass =
    "sticky top-0 z-10 bg-white pb-2 shadow-[inset_0_-1px_0_#E5E8EC]";

  return (
    <section className="flex flex-col rounded-[10px] border border-[#E5E8EC] bg-white p-5 lg:col-span-7">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-[#23292E]">
            Clientes com maior atenção operacional
          </h2>
          <p className="text-xs text-[#687082]">
            Ordenados por entregas vencidas em aberto e pendências de validação
          </p>
        </div>
        {!loadingInitial && total > 0 && (
          <span className="rounded-full bg-[#F6F8F9] px-2.5 py-0.5 text-[11px] font-medium text-[#687082] tabular-nums ring-1 ring-[#E5E8EC]">
            {items.length} de {total} clientes
          </span>
        )}
      </div>

      {loadingInitial && items.length === 0 ? (
        <div className="mt-4 space-y-2">
          {[1, 2, 3, 4, 5].map((r) => (
            <div
              key={r}
              className="h-9 animate-pulse rounded-[6px] bg-[#F6F8F9]"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="py-10 text-center text-xs text-[#8B93A4]">
          Nenhum cliente com entregas para o recorte atual.
        </p>
      ) : (
        <div
          ref={scrollRef}
          className="mt-4 max-h-[300px] overflow-x-auto overflow-y-auto pr-1"
        >
          <table className="min-w-full text-left text-xs">
            <thead>
              <tr className="text-[11px] font-medium text-[#687082]">
                <th className={`font-medium ${stickyHeaderClass}`}>Cliente</th>
                <th className={`text-right font-medium ${stickyHeaderClass}`}>
                  Em aberto
                </th>
                <th className={`text-right font-medium ${stickyHeaderClass}`}>
                  Em atraso
                </th>
                <th className={`text-right font-medium ${stickyHeaderClass}`}>
                  Aguard. cliente
                </th>
                <th className={`text-right font-medium ${stickyHeaderClass}`}>
                  % no prazo
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8EC] tabular-nums">
              {items.map((client) => {
                const clientKey = String(client.client_id);
                return (
                  <tr
                    key={client.client_id}
                    onClick={() =>
                      onJumpToDeliveries({
                        filters: { clientId: clientKey, quickFilter: "all" },
                        sortBy: "priority",
                        sortDir: "asc",
                      })
                    }
                    className="cursor-pointer hover:bg-[#F9FAFB]"
                  >
                    <td className="py-2.5 font-medium text-[#23292E]">
                      {client.client_name}
                    </td>
                    <td className="py-2.5 text-right text-[#404555]">
                      {client.open_deliveries > 0 ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onJumpToDeliveries({
                              filters: {
                                clientId: clientKey,
                                quickFilter: "open",
                                status: "",
                              },
                              sortBy: "due_date",
                              sortDir: "asc",
                            });
                          }}
                          className="hover:text-[#1649FF] hover:underline"
                        >
                          {client.open_deliveries}
                        </button>
                      ) : (
                        client.open_deliveries
                      )}
                    </td>
                    <td
                      className={`py-2.5 text-right font-medium ${
                        client.currently_overdue > 0
                          ? "text-[#DC2626]"
                          : "text-[#8B93A4]"
                      }`}
                    >
                      {client.currently_overdue > 0 ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onJumpToDeliveries({
                              filters: {
                                clientId: clientKey,
                                quickFilter: "overdue",
                                status: "",
                              },
                              sortBy: "due_date",
                              sortDir: "asc",
                            });
                          }}
                          className="hover:underline"
                        >
                          {client.currently_overdue}
                        </button>
                      ) : (
                        client.currently_overdue
                      )}
                    </td>
                    <td className="py-2.5 text-right text-[#404555]">
                      {client.awaiting_client_action > 0 ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onJumpToDeliveries({
                              filters: {
                                clientId: clientKey,
                                quickFilter: "awaiting_client",
                                status: "",
                              },
                              sortBy: "due_date",
                              sortDir: "asc",
                            });
                          }}
                          className="hover:text-[#1649FF] hover:underline"
                        >
                          {client.awaiting_client_action}
                        </button>
                      ) : (
                        client.awaiting_client_action
                      )}
                    </td>
                    <td className="py-2.5 text-right text-[#687082]">
                      {client.on_time_rate_pct !== null
                        ? `${client.on_time_rate_pct}%`
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {(hasMore || loadingMore) && (
            <div ref={sentinelRef} className="py-2.5 text-center text-[11px] text-[#687082]">
              {loadingMore ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3 w-3 animate-spin text-[#1649FF]" />
                  <span>Carregando mais clientes...</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  className="font-medium text-[#687082] hover:text-[#1649FF] tabular-nums"
                >
                  Carregar mais clientes ({items.length} de {total})
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function InsightsView({
  role,
  token,
  scopeQuery,
  refreshTick,
  summary,
  metadata,
  activeFilters,
  loading,
  onChangeScopeFilter,
  onResetScopeFilters,
  onJumpToDeliveries,
}: InsightsViewProps) {
  const isAnalyst = role === "analyst";

  if (loading && !summary) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-[10px] border border-[#E5E8EC] bg-white" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="h-64 animate-pulse rounded-[10px] border border-[#E5E8EC] bg-white" />
          <div className="h-64 animate-pulse rounded-[10px] border border-[#E5E8EC] bg-white" />
        </div>
      </div>
    );
  }

  if (!summary) {
    return null;
  }

  const maxTrendCount = Math.max(
    1,
    ...summary.monthly_trend.map((m) =>
      Math.max(m.requested_count, m.approved_count)
    )
  );

  const maxStatusCount = Math.max(
    1,
    ...summary.by_status.map((s) => s.count)
  );

  const squadIdByName = new Map(
    (metadata?.squads || []).map((sq) => [sq.name, String(sq.id)])
  );

  const anomalyEntries = summary.import_batch
    ? Object.entries(summary.import_batch.anomalies_summary).sort(
        (a, b) => b[1] - a[1]
      )
    : [];

  const scopePills: Array<{
    key: string;
    label: string;
    clearPatch: Partial<FilterValues>;
  }> = [];

  if (activeFilters.search.trim()) {
    scopePills.push({
      key: "search",
      label: `Busca: "${activeFilters.search.trim()}"`,
      clearPatch: { search: "" },
    });
  }
  if (isAnalyst && activeFilters.assigneeId) {
    const assigneeName =
      activeFilters.assigneeId === "me"
        ? "Minhas entregas"
        : metadata?.assignees.find(
            (a) => String(a.id) === activeFilters.assigneeId
          )?.name || `Analista #${activeFilters.assigneeId}`;
    scopePills.push({
      key: "assignee",
      label: `Responsável: ${assigneeName}`,
      clearPatch: { assigneeId: "" },
    });
  }
  if (activeFilters.status) {
    scopePills.push({
      key: "status",
      label: `Etapa: ${STATUS_LABELS[activeFilters.status] || activeFilters.status}`,
      clearPatch: { status: "" },
    });
  }
  if (activeFilters.requestedMonth) {
    scopePills.push({
      key: "month",
      label: `Mês: ${formatYearMonthPtBr(activeFilters.requestedMonth)}`,
      clearPatch: { requestedMonth: "" },
    });
  }
  if (isAnalyst && activeFilters.qualityFlag) {
    scopePills.push({
      key: "qualityFlag",
      label: `Ressalva: ${QUALITY_FLAG_METADATA[activeFilters.qualityFlag]?.label || activeFilters.qualityFlag}`,
      clearPatch: { qualityFlag: "" },
    });
  }

  const hasAnyScopeFilter = Boolean(
    activeFilters.clientId ||
      activeFilters.squadId ||
      activeFilters.deliveryType ||
      scopePills.length > 0
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {isAnalyst && (
            <select
              aria-label="Recortar indicadores por cliente"
              value={activeFilters.clientId}
              onChange={(e) =>
                onChangeScopeFilter({ clientId: e.target.value })
              }
              className="h-8.5 max-w-[200px] rounded-[8px] border border-[#E5E8EC] bg-white px-2.5 text-xs text-[#404555] focus:border-[#1649FF] focus:outline-none"
            >
              <option value="">Todos os clientes</option>
              {(metadata?.clients || []).map((client) => (
                <option key={client.id} value={String(client.id)}>
                  {client.name}
                </option>
              ))}
            </select>
          )}

          {isAnalyst && (
            <select
              aria-label="Recortar indicadores por squad"
              value={activeFilters.squadId}
              onChange={(e) => onChangeScopeFilter({ squadId: e.target.value })}
              className="h-8.5 rounded-[8px] border border-[#E5E8EC] bg-white px-2.5 text-xs text-[#404555] focus:border-[#1649FF] focus:outline-none"
            >
              <option value="">Todas as squads</option>
              {(metadata?.squads || []).map((squad) => (
                <option key={squad.id} value={String(squad.id)}>
                  {squad.name}
                </option>
              ))}
              <option value="none">Sem squad</option>
            </select>
          )}

          <select
            aria-label="Recortar indicadores por tipo de entrega"
            value={activeFilters.deliveryType}
            onChange={(e) =>
              onChangeScopeFilter({ deliveryType: e.target.value })
            }
            className="h-8.5 rounded-[8px] border border-[#E5E8EC] bg-white px-2.5 text-xs text-[#404555] focus:border-[#1649FF] focus:outline-none"
          >
            <option value="">Todos os tipos</option>
            {(metadata?.delivery_types || []).map((dt) => (
              <option key={dt.key} value={dt.key}>
                {dt.label_pt || DELIVERY_TYPE_LABELS[dt.key] || dt.key}
              </option>
            ))}
          </select>

          {scopePills.map((pill) => (
            <span
              key={pill.key}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#CDD9FF] bg-[#EEF2FF] px-2.5 py-1 text-xs font-medium text-[#1649FF]"
            >
              <span>{pill.label}</span>
              <button
                type="button"
                onClick={() => onChangeScopeFilter(pill.clearPatch)}
                aria-label={`Remover filtro ${pill.label}`}
                className="rounded-full p-0.5 hover:bg-black/10"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}

          {hasAnyScopeFilter && (
            <button
              type="button"
              onClick={onResetScopeFilters}
              className="pressable inline-flex h-8.5 items-center gap-1 rounded-[8px] px-2.5 text-xs font-medium text-[#687082] hover:bg-white hover:text-[#23292E]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Limpar recorte
            </button>
          )}
        </div>

        <span className="text-[11px] text-[#8B93A4]">
          Clique em qualquer barra, linha ou indicador para abrir as entregas
          correspondentes
        </span>
      </div>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-[#E5E8EC] lg:grid-cols-4">
        <button
          type="button"
          onClick={() =>
            onJumpToDeliveries({
              filters: { quickFilter: "delivered_on_time", status: "" },
              sortBy: "delivered_date",
              sortDir: "desc",
            })
          }
          className="pressable group bg-white px-4 py-3.5 text-left hover:bg-[#F9FAFB]"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[#687082] group-hover:text-[#1649FF]">
              Entregas aprovadas no prazo
            </p>
            <ArrowUpRight className="h-3.5 w-3.5 text-[#8B93A4] opacity-0 transition-opacity group-hover:opacity-100" />
          </div>
          <p className="mt-1.5 font-display text-2xl font-semibold text-[#23292E] tabular-nums">
            {summary.on_time_rate_pct !== null
              ? `${summary.on_time_rate_pct}%`
              : "—"}
          </p>
          <p className="mt-0.5 text-[11px] text-[#8B93A4]">
            {summary.approved_total} concluídas ·{" "}
            {summary.delivered_late_historical} com atraso histórico
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            onJumpToDeliveries({
              filters: { status: "approved", quickFilter: "all" },
              sortBy: "delivered_date",
              sortDir: "desc",
            })
          }
          className="pressable group bg-white px-4 py-3.5 text-left hover:bg-[#F9FAFB]"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[#687082] group-hover:text-[#1649FF]">
              Tempo médio de ciclo (lead time)
            </p>
            <ArrowUpRight className="h-3.5 w-3.5 text-[#8B93A4] opacity-0 transition-opacity group-hover:opacity-100" />
          </div>
          <p className="mt-1.5 font-display text-2xl font-semibold text-[#23292E] tabular-nums">
            {summary.avg_lead_time_days !== null
              ? `${summary.avg_lead_time_days} dias`
              : "—"}
          </p>
          <p className="mt-0.5 text-[11px] text-[#8B93A4]">
            Da solicitação até o envio ao cliente
          </p>
        </button>

        <div className="bg-white px-4 py-3.5">
          <p className="text-xs font-medium text-[#687082]">
            Passivo em atraso vs. histórico
          </p>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-2 tabular-nums">
            <button
              type="button"
              onClick={() =>
                onJumpToDeliveries({
                  filters: { quickFilter: "overdue", status: "" },
                  sortBy: "due_date",
                  sortDir: "asc",
                })
              }
              className={`font-display text-2xl font-semibold hover:underline ${
                summary.currently_overdue > 0
                  ? "text-[#DC2626]"
                  : "text-[#23292E]"
              }`}
              title="Ver entregas abertas em atraso ordenadas pelo prazo mais crítico"
            >
              {summary.currently_overdue}
            </button>
            <button
              type="button"
              onClick={() =>
                onJumpToDeliveries({
                  filters: { quickFilter: "delivered_late", status: "" },
                  sortBy: "delivered_date",
                  sortDir: "desc",
                })
              }
              className="text-xs text-[#687082] hover:text-[#1649FF] hover:underline"
              title="Ver entregas concluídas fora do prazo"
            >
              abertas / {summary.delivered_late_historical} passadas
            </button>
          </div>
          <p className="mt-0.5 text-[11px] text-[#8B93A4]">
            Clique para abrir risco aberto ou concluídas fora do prazo
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            onJumpToDeliveries({
              filters: { quickFilter: "all" },
              sortBy: "revisions",
              sortDir: "desc",
            })
          }
          className="pressable group bg-white px-4 py-3.5 text-left hover:bg-[#F9FAFB]"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[#687082] group-hover:text-[#1649FF]">
              Média de revisões por entrega
            </p>
            <ArrowUpRight className="h-3.5 w-3.5 text-[#8B93A4] opacity-0 transition-opacity group-hover:opacity-100" />
          </div>
          <p className="mt-1.5 font-display text-2xl font-semibold text-[#23292E] tabular-nums">
            {summary.avg_revisions !== null ? summary.avg_revisions : "—"}
          </p>
          <p className="mt-0.5 text-[11px] text-[#8B93A4]">
            Ver entregas ordenadas por maior volume de revisões
          </p>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rounded-[10px] border border-[#E5E8EC] bg-white p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#23292E]">
                Evolução mensal de entregas
              </h2>
              <p className="text-xs text-[#687082]">
                Clique em uma barra para ver as demandas do mês (ou no segmento
                de prazo/atraso)
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#687082]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-xs bg-slate-200" />
                Solicitadas
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-xs bg-[#1649FF]" />
                No prazo
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-xs bg-amber-400" />
                Com atraso
              </span>
            </div>
          </div>

          {summary.monthly_trend.length === 0 ? (
            <p className="py-12 text-center text-xs text-[#8B93A4]">
              Sem dados históricos para o recorte selecionado.
            </p>
          ) : (
            <div className="mt-6 flex h-48 items-end gap-1.5 sm:gap-2.5">
              {summary.monthly_trend.map((month) => {
                const reqHeight = Math.max(
                  6,
                  Math.round((month.requested_count / maxTrendCount) * 140)
                );
                const onTimeHeight = Math.round(
                  (month.on_time_approved_count / maxTrendCount) * 140
                );
                const lateHeight = Math.round(
                  (month.late_approved_count / maxTrendCount) * 140
                );
                const isSelectedMonth =
                  activeFilters.requestedMonth === month.year_month;

                const jumpAllMonth = () =>
                  onJumpToDeliveries({
                    filters: {
                      requestedMonth: month.year_month,
                      quickFilter: "all",
                      status: "",
                    },
                    sortBy: "requested_date",
                    sortDir: "desc",
                  });

                return (
                  <div
                    key={month.year_month}
                    role="button"
                    tabIndex={0}
                    onClick={jumpAllMonth}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        jumpAllMonth();
                      }
                    }}
                    className={`group flex min-w-0 flex-1 cursor-pointer flex-col items-center rounded-[6px] px-0.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1649FF]/40 ${
                      isSelectedMonth ? "bg-[#EEF2FF]/70" : "hover:bg-[#F6F8F9]"
                    }`}
                    title={`${formatYearMonthPtBr(month.year_month)}: ${month.requested_count} solicitadas · ${month.on_time_approved_count} no prazo · ${month.late_approved_count} com atraso (clique para abrir na tabela)`}
                  >
                    <span className="mb-1 text-[10px] font-medium text-[#687082] opacity-0 transition-opacity group-hover:opacity-100 tabular-nums">
                      {month.requested_count}
                    </span>
                    <div className="flex items-end gap-1">
                      <div
                        style={{ height: `${reqHeight}px` }}
                        className="w-2.5 rounded-t-[3px] bg-slate-200 transition-colors group-hover:bg-slate-300 sm:w-3"
                      />
                      <div className="flex w-2.5 flex-col justify-end overflow-hidden rounded-t-[3px] sm:w-3">
                        {lateHeight > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToDeliveries({
                                filters: {
                                  requestedMonth: month.year_month,
                                  quickFilter: "delivered_late",
                                  status: "",
                                },
                                sortBy: "delivered_date",
                                sortDir: "desc",
                              });
                            }}
                            style={{ height: `${lateHeight}px` }}
                            title={`${formatYearMonthPtBr(month.year_month)}: ver ${month.late_approved_count} concluídas com atraso`}
                            aria-label={`Ver ${month.late_approved_count} entregas com atraso em ${formatYearMonthPtBr(month.year_month)}`}
                            className="w-full cursor-pointer bg-amber-400 hover:bg-amber-500"
                          />
                        )}
                        {onTimeHeight > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onJumpToDeliveries({
                                filters: {
                                  requestedMonth: month.year_month,
                                  quickFilter: "delivered_on_time",
                                  status: "",
                                },
                                sortBy: "delivered_date",
                                sortDir: "desc",
                              });
                            }}
                            style={{ height: `${onTimeHeight}px` }}
                            title={`${formatYearMonthPtBr(month.year_month)}: ver ${month.on_time_approved_count} aprovadas no prazo`}
                            aria-label={`Ver ${month.on_time_approved_count} entregas aprovadas no prazo em ${formatYearMonthPtBr(month.year_month)}`}
                            className="w-full cursor-pointer bg-[#1649FF] hover:bg-[#123CE0]"
                          />
                        )}
                      </div>
                    </div>
                    <span className="mt-2 truncate text-[10px] font-medium text-[#687082] group-hover:text-[#1649FF] tabular-nums">
                      {formatYearMonthPtBr(month.year_month)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-[10px] border border-[#E5E8EC] bg-white p-5 lg:col-span-5">
          <h2 className="font-display text-sm font-semibold text-[#23292E]">
            Distribuição por etapa do fluxo
          </h2>
          <p className="text-xs text-[#687082]">
            Clique em qualquer etapa para abrir as entregas correspondentes
          </p>

          <div className="mt-4 space-y-2.5">
            {summary.by_status.map((st) => {
              const widthPct = Math.max(
                st.count > 0 ? 3 : 0,
                Math.round((st.count / maxStatusCount) * 100)
              );
              return (
                <button
                  key={st.status}
                  type="button"
                  onClick={() =>
                    onJumpToDeliveries({
                      filters: { status: st.status, quickFilter: "all" },
                      sortBy: st.is_terminal ? "delivered_date" : "due_date",
                      sortDir: st.is_terminal ? "desc" : "asc",
                    })
                  }
                  className="group block w-full rounded-[8px] p-1.5 text-left hover:bg-[#F6F8F9]"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#23292E] group-hover:text-[#1649FF]">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          STATUS_DOT_CLASSES[st.status] || "bg-slate-400"
                        }`}
                      />
                      {st.label_pt}
                    </span>
                    <span className="font-medium text-[#404555] tabular-nums">
                      {st.count}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F1F3F6]">
                    <div
                      style={{ width: `${widthPct}%` }}
                      className="h-full rounded-full bg-[#23292E] group-hover:bg-[#1649FF]"
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section
          className={`rounded-[10px] border border-[#E5E8EC] bg-white p-5 ${
            isAnalyst ? "lg:col-span-5" : "lg:col-span-12"
          }`}
        >
          <h2 className="font-display text-sm font-semibold text-[#23292E]">
            Volume e pontualidade por tipo de entrega
          </h2>
          <p className="text-xs text-[#687082]">
            Relatórios seguem direto para produção; Análises e Conteúdos exigem
            validação prévia de planejamento
          </p>

          <div className="mt-4 divide-y divide-[#E5E8EC]">
            {summary.by_delivery_type.map((item) => (
              <div
                key={item.delivery_type}
                role="button"
                tabIndex={0}
                onClick={() =>
                  onJumpToDeliveries({
                    filters: {
                      deliveryType: item.delivery_type,
                      quickFilter: "all",
                    },
                    sortBy: "priority",
                    sortDir: "asc",
                  })
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onJumpToDeliveries({
                      filters: {
                        deliveryType: item.delivery_type,
                        quickFilter: "all",
                      },
                      sortBy: "priority",
                      sortDir: "asc",
                    });
                  }
                }}
                className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[6px] px-1.5 py-3 text-left hover:bg-[#F9FAFB]"
              >
                <div>
                  <p className="text-xs font-semibold text-[#23292E]">
                    {item.label_pt}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#687082] tabular-nums">
                    {item.open_deliveries} em aberto ·{" "}
                    {item.delivered_late_historical} concluídas fora do prazo
                  </p>
                </div>
                <div className="flex items-center gap-3 tabular-nums">
                  {item.currently_overdue > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onJumpToDeliveries({
                          filters: {
                            deliveryType: item.delivery_type,
                            quickFilter: "overdue",
                            status: "",
                          },
                          sortBy: "due_date",
                          sortDir: "asc",
                        });
                      }}
                      className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-medium text-[#DC2626] hover:bg-rose-100"
                      title={`Ver ${item.currently_overdue} entregas de ${item.label_pt} em atraso`}
                    >
                      {item.currently_overdue} atrasadas
                    </button>
                  )}
                  <span className="font-display text-base font-semibold text-[#23292E]">
                    {item.total_deliveries}
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-[#8B93A4]" />
                </div>
              </div>
            ))}
          </div>
        </section>

        {isAnalyst && (
          <section className="rounded-[10px] border border-[#E5E8EC] bg-white p-5 lg:col-span-7">
            <h2 className="font-display text-sm font-semibold text-[#23292E]">
              Carga operacional por Squad
            </h2>
            <p className="text-xs text-[#687082]">
              Clique na Squad ou em um indicador específico da linha para abrir
              a fila correspondente
            </p>

            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5E8EC] text-[11px] font-medium text-[#687082]">
                    <th className="pb-2 font-medium">Squad</th>
                    <th className="pb-2 text-right font-medium">Total</th>
                    <th className="pb-2 text-right font-medium">Em aberto</th>
                    <th className="pb-2 text-right font-medium">Atrasadas</th>
                    <th className="pb-2 text-right font-medium">
                      Sem responsável
                    </th>
                    <th className="pb-2 text-right font-medium">
                      Atraso hist.
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E8EC] tabular-nums">
                  {summary.by_squad.map((sq) => {
                    const sqKey =
                      sq.squad_name === "Sem squad"
                        ? "none"
                        : squadIdByName.get(sq.squad_name);
                    return (
                      <tr
                        key={sq.squad_name}
                        onClick={() => {
                          if (sqKey) {
                            onJumpToDeliveries({
                              filters: { squadId: sqKey, quickFilter: "all" },
                              sortBy: "priority",
                              sortDir: "asc",
                            });
                          }
                        }}
                        className={
                          sqKey
                            ? "cursor-pointer hover:bg-[#F9FAFB]"
                            : undefined
                        }
                      >
                        <td className="py-2.5 font-medium text-[#23292E]">
                          {sq.squad_name}
                        </td>
                        <td className="py-2.5 text-right text-[#404555]">
                          {sq.total_deliveries}
                        </td>
                        <td className="py-2.5 text-right text-[#404555]">
                          {sqKey && sq.open_deliveries > 0 ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onJumpToDeliveries({
                                  filters: {
                                    squadId: sqKey,
                                    quickFilter: "open",
                                    status: "",
                                  },
                                  sortBy: "due_date",
                                  sortDir: "asc",
                                });
                              }}
                              className="hover:text-[#1649FF] hover:underline"
                            >
                              {sq.open_deliveries}
                            </button>
                          ) : (
                            sq.open_deliveries
                          )}
                        </td>
                        <td
                          className={`py-2.5 text-right font-medium ${
                            sq.currently_overdue > 0
                              ? "text-[#DC2626]"
                              : "text-[#8B93A4]"
                          }`}
                        >
                          {sqKey && sq.currently_overdue > 0 ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onJumpToDeliveries({
                                  filters: {
                                    squadId: sqKey,
                                    quickFilter: "overdue",
                                    status: "",
                                  },
                                  sortBy: "due_date",
                                  sortDir: "asc",
                                });
                              }}
                              className="hover:underline"
                            >
                              {sq.currently_overdue}
                            </button>
                          ) : (
                            sq.currently_overdue
                          )}
                        </td>
                        <td
                          className={`py-2.5 text-right font-medium ${
                            sq.needs_reassignment > 0
                              ? "text-[#DC2626]"
                              : "text-[#8B93A4]"
                          }`}
                        >
                          {sqKey && sq.needs_reassignment > 0 ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onJumpToDeliveries({
                                  filters: {
                                    squadId: sqKey,
                                    quickFilter: "needs_reassignment",
                                    status: "",
                                  },
                                  sortBy: "due_date",
                                  sortDir: "asc",
                                });
                              }}
                              className="hover:underline"
                            >
                              {sq.needs_reassignment}
                            </button>
                          ) : (
                            sq.needs_reassignment
                          )}
                        </td>
                        <td className="py-2.5 text-right text-[#687082]">
                          {sqKey && sq.delivered_late_historical > 0 ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onJumpToDeliveries({
                                  filters: {
                                    squadId: sqKey,
                                    quickFilter: "delivered_late",
                                    status: "",
                                  },
                                  sortBy: "delivered_date",
                                  sortDir: "desc",
                                });
                              }}
                              className="hover:text-[#1649FF] hover:underline"
                            >
                              {sq.delivered_late_historical}
                            </button>
                          ) : (
                            sq.delivered_late_historical
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      {isAnalyst && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <LazyClientsCard
            token={token}
            scopeQuery={scopeQuery}
            refreshTick={refreshTick}
            fallbackItems={summary.top_clients}
            onJumpToDeliveries={onJumpToDeliveries}
          />

          <section className="rounded-[10px] border border-[#E5E8EC] bg-white p-5 lg:col-span-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-[#23292E]">
                  Qualidade e saneamento da origem
                </h2>
                <p className="text-xs text-[#687082]">
                  Clique em uma ressalva abaixo para filtrar os respectivos
                  registros na tabela
                </p>
              </div>
              <Database className="h-4 w-4 shrink-0 text-[#1649FF]" />
            </div>

            {summary.import_batch ? (
              <>
                <div className="mt-4 grid grid-cols-3 gap-2 rounded-[8px] bg-[#F6F8F9] p-3 text-center tabular-nums">
                  <div>
                    <p className="text-[11px] text-[#687082]">Linhas brutas</p>
                    <p className="mt-0.5 font-display text-base font-semibold text-[#23292E]">
                      {summary.import_batch.raw_row_count}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#687082]">Únicas</p>
                    <p className="mt-0.5 font-display text-base font-semibold text-[#23292E]">
                      {summary.import_batch.deduplicated_row_count}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#687082]">Com ressalva</p>
                    <p className="mt-0.5 font-display text-base font-semibold text-[#D97706]">
                      {summary.quality_anomalies_count}
                    </p>
                  </div>
                </div>

                <div className="mt-3 max-h-48 space-y-1 overflow-y-auto pr-1">
                  {anomalyEntries.map(([flag, count]) => {
                    const meta = QUALITY_FLAG_METADATA[flag];
                    return (
                      <button
                        key={flag}
                        type="button"
                        onClick={() =>
                          onJumpToDeliveries({
                            filters: {
                              qualityFlag: flag,
                              quickFilter: "all",
                              status: "",
                            },
                            sortBy: "id",
                            sortDir: "asc",
                          })
                        }
                        className="group flex w-full items-center justify-between gap-2 rounded-[6px] px-2 py-1 text-left text-xs hover:bg-[#F6F8F9]"
                        title={
                          meta?.description ||
                          `Filtrar registros com ressalva ${flag}`
                        }
                      >
                        <span className="truncate text-[#404555] group-hover:text-[#1649FF]">
                          {meta?.label || flag}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] font-medium text-[#23292E] tabular-nums">
                          {count}
                          <ArrowUpRight className="h-3 w-3 text-[#8B93A4] opacity-0 transition-opacity group-hover:opacity-100" />
                        </span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onJumpToDeliveries({
                      filters: {
                        quickFilter: "has_quality_flags",
                        qualityFlag: "",
                        status: "",
                      },
                      sortBy: "id",
                      sortDir: "asc",
                    })
                  }
                  className="pressable mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-[8px] border border-[#E5E8EC] bg-white py-2 text-xs font-medium text-[#23292E] hover:bg-[#F6F8F9]"
                >
                  <span>Inspecionar todas com ressalva na tabela</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <p className="mt-6 text-xs text-[#8B93A4]">
                Nenhum lote de importação registrado neste ambiente.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
