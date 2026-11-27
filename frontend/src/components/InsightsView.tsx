"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Database, Loader2, RotateCcw } from "lucide-react";
import { api } from "@/lib/api";
import {
  QUALITY_FLAG_METADATA,
  STATUS_DOT_CLASSES,
  formatYearMonthPtBr,
} from "@/lib/labels";
import { mergeUniqueById, planWindowReload } from "@/lib/lazy-list";
import type {
  ClientSummaryItem,
  DashboardClientSortBy,
  DashboardSummaryQuery,
  DashboardSummaryResponse,
  DeliverySortBy,
  MetadataResponse,
  SortDirection,
  SquadBreakdownItem,
  UserRole,
} from "@/lib/types";
import { useInfiniteScroll } from "@/lib/use-infinite-scroll";
import { splitCsvTokens, type FilterValues } from "@/lib/url-state";
import {
  ActiveFilterPills,
  ScopeFilterPopoverButton,
  buildActiveFilterPills,
} from "./ScopeFilterControls";
import {
  MultiSelectFilterBody,
  NumberFilterBody,
  TableColumnHeader,
  type SelectFilterOption,
} from "./TableColumnPopover";

const CLIENTS_BATCH_SIZE = 10;

export interface InsightJumpTarget {
  filters: Partial<FilterValues>;
  sortBy?: DeliverySortBy;
  sortDir?: SortDirection;
}

interface InsightsViewProps {
  role: UserRole;
  currentAssigneeId?: number | null;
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

interface ClientsTableFilterState {
  sortBy: DashboardClientSortBy;
  sortDir: SortDirection;
  clientCsv: string;
  openMin: string;
  openMax: string;
  overdueMin: string;
  overdueMax: string;
  awaitingMin: string;
  awaitingMax: string;
  ontimeMin: string;
  ontimeMax: string;
}

const DEFAULT_CLIENTS_TABLE_FILTER: ClientsTableFilterState = {
  sortBy: "default",
  sortDir: "desc",
  clientCsv: "",
  openMin: "",
  openMax: "",
  overdueMin: "",
  overdueMax: "",
  awaitingMin: "",
  awaitingMax: "",
  ontimeMin: "",
  ontimeMax: "",
};

function hasActiveClientsTableFilter(f: ClientsTableFilterState): boolean {
  return Boolean(
    f.clientCsv ||
      f.openMin ||
      f.openMax ||
      f.overdueMin ||
      f.overdueMax ||
      f.awaitingMin ||
      f.awaitingMax ||
      f.ontimeMin ||
      f.ontimeMax
  );
}

interface LazyClientsCardProps {
  token: string;
  scopeQuery: DashboardSummaryQuery;
  metadata: MetadataResponse | null;
  refreshTick: number;
  fallbackItems: ClientSummaryItem[];
  onJumpToDeliveries: (target: InsightJumpTarget) => void;
}

function LazyClientsCard({
  token,
  scopeQuery,
  metadata,
  refreshTick,
  fallbackItems,
  onJumpToDeliveries,
}: LazyClientsCardProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [tableFilter, setTableFilter] = useState<ClientsTableFilterState>(
    DEFAULT_CLIENTS_TABLE_FILTER
  );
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

  const effectiveClientsQuery = useMemo(
    () => ({
      ...scopeQuery,
      table_client_ids: tableFilter.clientCsv || undefined,
      open_min: tableFilter.openMin ? Number(tableFilter.openMin) : undefined,
      open_max: tableFilter.openMax ? Number(tableFilter.openMax) : undefined,
      overdue_min: tableFilter.overdueMin
        ? Number(tableFilter.overdueMin)
        : undefined,
      overdue_max: tableFilter.overdueMax
        ? Number(tableFilter.overdueMax)
        : undefined,
      awaiting_min: tableFilter.awaitingMin
        ? Number(tableFilter.awaitingMin)
        : undefined,
      awaiting_max: tableFilter.awaitingMax
        ? Number(tableFilter.awaitingMax)
        : undefined,
      ontime_min: tableFilter.ontimeMin
        ? Number(tableFilter.ontimeMin)
        : undefined,
      ontime_max: tableFilter.ontimeMax
        ? Number(tableFilter.ontimeMax)
        : undefined,
      sort_by: tableFilter.sortBy,
      sort_dir: tableFilter.sortDir,
    }),
    [scopeQuery, tableFilter]
  );

  const querySignature = useMemo(
    () => JSON.stringify(effectiveClientsQuery),
    [effectiveClientsQuery]
  );

  useEffect(() => {
    const isQueryChange = prevSignatureRef.current !== querySignature;
    const isSilentRefresh =
      !isQueryChange && prevRefreshTickRef.current !== refreshTick;

    prevSignatureRef.current = querySignature;
    prevRefreshTickRef.current = refreshTick;

    const cycleId = cycleRef.current + 1;
    cycleRef.current = cycleId;
    loadingMoreGuardRef.current = false;

    if (isQueryChange) {
      setLoadingInitial(true);
      setLoadingMore(false);
      if (scrollRef.current) {
        scrollRef.current.scrollTop = 0;
      }

      void api
        .listDashboardClients(token, {
          ...effectiveClientsQuery,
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
            ...effectiveClientsQuery,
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
          combined = mergeUniqueById(
            combined,
            res.data.items,
            (c) => c.client_id
          );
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
  }, [querySignature, refreshTick, effectiveClientsQuery, token]);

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
      ...effectiveClientsQuery,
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
  }, [loadingInitial, effectiveClientsQuery, token]);

  const hasMore = items.length < total;

  const sentinelRef = useInfiniteScroll({
    hasMore,
    loading: loadingInitial || loadingMore,
    onLoadMore: loadMore,
    rootRef: scrollRef,
    rootMargin: "140px",
  });

  const clientOptions = useMemo<SelectFilterOption[]>(
    () =>
      (metadata?.clients || []).map((c) => ({
        value: String(c.id),
        label: c.name,
      })),
    [metadata?.clients]
  );

  const patchFilter = useCallback(
    (patch: Partial<ClientsTableFilterState>) => {
      setTableFilter((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const bindSort =
    (field: Exclude<DashboardClientSortBy, "default">) =>
    (dir: SortDirection | null) => {
      if (!dir) {
        patchFilter({ sortBy: "default", sortDir: "desc" });
        return;
      }
      patchFilter({ sortBy: field, sortDir: dir });
    };

  const sortFor = (
    field: Exclude<DashboardClientSortBy, "default">
  ): SortDirection | null =>
    tableFilter.sortBy === field ? tableFilter.sortDir : null;

  const isTableFiltered = hasActiveClientsTableFilter(tableFilter);
  const selectedClientCount = splitCsvTokens(tableFilter.clientCsv).length;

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
            Clique nos cabeçalhos para filtrar ou ordenar por indicador
          </p>
        </div>
        <div className="flex items-center gap-2">
          {(isTableFiltered || tableFilter.sortBy !== "default") && (
            <button
              type="button"
              onClick={() => setTableFilter(DEFAULT_CLIENTS_TABLE_FILTER)}
              className="inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 text-[11px] font-medium text-[#1649FF] hover:bg-[#EEF2FF]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Resetar tabela</span>
            </button>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F6F8F9] px-2.5 py-0.5 text-[11px] font-medium text-[#687082] tabular-nums ring-1 ring-[#E5E8EC]">
            {loadingInitial && items.length > 0 && (
              <Loader2 className="h-3 w-3 animate-spin text-[#1649FF]" />
            )}
            <span>
              {items.length} de {total} clientes
            </span>
          </span>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="mt-4 max-h-[300px] overflow-x-auto overflow-y-auto pr-1"
      >
        <table className="min-w-full text-left text-xs">
          <thead>
            <tr className="text-[11px] font-medium text-[#687082]">
              <th className={`font-medium ${stickyHeaderClass}`}>
                <TableColumnHeader
                  label="Cliente"
                  kind="category"
                  width={276}
                  sortDirection={sortFor("client_name")}
                  onSortChange={bindSort("client_name")}
                  isFiltered={selectedClientCount > 0}
                  filterBadgeCount={selectedClientCount}
                  onClearFilter={() => patchFilter({ clientCsv: "" })}
                >
                  <MultiSelectFilterBody
                    options={clientOptions}
                    selectedCsv={tableFilter.clientCsv}
                    onChangeCsv={(clientCsv) => patchFilter({ clientCsv })}
                    searchPlaceholder="Buscar cliente..."
                  />
                </TableColumnHeader>
              </th>

              <th className={`text-right font-medium ${stickyHeaderClass}`}>
                <TableColumnHeader
                  label="Em aberto"
                  kind="number"
                  align="right"
                  width={248}
                  sortDirection={sortFor("open_deliveries")}
                  onSortChange={bindSort("open_deliveries")}
                  isFiltered={Boolean(
                    tableFilter.openMin || tableFilter.openMax
                  )}
                  onClearFilter={() =>
                    patchFilter({ openMin: "", openMax: "" })
                  }
                >
                  <NumberFilterBody
                    minValue={tableFilter.openMin}
                    maxValue={tableFilter.openMax}
                    presets={[
                      {
                        key: "gt0",
                        label: "Com abertas (> 0)",
                        active:
                          tableFilter.openMin === "1" && !tableFilter.openMax,
                        onSelect: () =>
                          patchFilter(
                            tableFilter.openMin === "1" && !tableFilter.openMax
                              ? { openMin: "", openMax: "" }
                              : { openMin: "1", openMax: "" }
                          ),
                      },
                      {
                        key: "eq0",
                        label: "Zero abertas (0)",
                        active:
                          tableFilter.openMin === "0" &&
                          tableFilter.openMax === "0",
                        onSelect: () =>
                          patchFilter(
                            tableFilter.openMin === "0" &&
                              tableFilter.openMax === "0"
                              ? { openMin: "", openMax: "" }
                              : { openMin: "0", openMax: "0" }
                          ),
                      },
                    ]}
                    onChangeRange={(openMin, openMax) =>
                      patchFilter({ openMin, openMax })
                    }
                  />
                </TableColumnHeader>
              </th>

              <th className={`text-right font-medium ${stickyHeaderClass}`}>
                <TableColumnHeader
                  label="Em atraso"
                  kind="number"
                  align="right"
                  width={248}
                  sortDirection={sortFor("currently_overdue")}
                  onSortChange={bindSort("currently_overdue")}
                  isFiltered={Boolean(
                    tableFilter.overdueMin || tableFilter.overdueMax
                  )}
                  onClearFilter={() =>
                    patchFilter({ overdueMin: "", overdueMax: "" })
                  }
                >
                  <NumberFilterBody
                    minValue={tableFilter.overdueMin}
                    maxValue={tableFilter.overdueMax}
                    presets={[
                      {
                        key: "overdue_gt0",
                        label: "Com atraso (> 0)",
                        active:
                          tableFilter.overdueMin === "1" &&
                          !tableFilter.overdueMax,
                        onSelect: () =>
                          patchFilter(
                            tableFilter.overdueMin === "1" &&
                              !tableFilter.overdueMax
                              ? { overdueMin: "", overdueMax: "" }
                              : { overdueMin: "1", overdueMax: "" }
                          ),
                      },
                      {
                        key: "overdue_eq0",
                        label: "Sem atraso (0)",
                        active:
                          tableFilter.overdueMin === "0" &&
                          tableFilter.overdueMax === "0",
                        onSelect: () =>
                          patchFilter(
                            tableFilter.overdueMin === "0" &&
                              tableFilter.overdueMax === "0"
                              ? { overdueMin: "", overdueMax: "" }
                              : { overdueMin: "0", overdueMax: "0" }
                          ),
                      },
                    ]}
                    onChangeRange={(overdueMin, overdueMax) =>
                      patchFilter({ overdueMin, overdueMax })
                    }
                  />
                </TableColumnHeader>
              </th>

              <th className={`text-right font-medium ${stickyHeaderClass}`}>
                <TableColumnHeader
                  label="Aguard. cliente"
                  kind="number"
                  align="right"
                  width={256}
                  sortDirection={sortFor("awaiting_client_action")}
                  onSortChange={bindSort("awaiting_client_action")}
                  isFiltered={Boolean(
                    tableFilter.awaitingMin || tableFilter.awaitingMax
                  )}
                  onClearFilter={() =>
                    patchFilter({ awaitingMin: "", awaitingMax: "" })
                  }
                >
                  <NumberFilterBody
                    minValue={tableFilter.awaitingMin}
                    maxValue={tableFilter.awaitingMax}
                    presets={[
                      {
                        key: "awaiting_gt0",
                        label: "Aguardando (> 0)",
                        active:
                          tableFilter.awaitingMin === "1" &&
                          !tableFilter.awaitingMax,
                        onSelect: () =>
                          patchFilter(
                            tableFilter.awaitingMin === "1" &&
                              !tableFilter.awaitingMax
                              ? { awaitingMin: "", awaitingMax: "" }
                              : { awaitingMin: "1", awaitingMax: "" }
                          ),
                      },
                    ]}
                    onChangeRange={(awaitingMin, awaitingMax) =>
                      patchFilter({ awaitingMin, awaitingMax })
                    }
                  />
                </TableColumnHeader>
              </th>

              <th className={`text-right font-medium ${stickyHeaderClass}`}>
                <TableColumnHeader
                  label="% no prazo"
                  kind="number"
                  align="right"
                  width={252}
                  sortDirection={sortFor("on_time_rate_pct")}
                  onSortChange={bindSort("on_time_rate_pct")}
                  isFiltered={Boolean(
                    tableFilter.ontimeMin || tableFilter.ontimeMax
                  )}
                  onClearFilter={() =>
                    patchFilter({ ontimeMin: "", ontimeMax: "" })
                  }
                >
                  <NumberFilterBody
                    minValue={tableFilter.ontimeMin}
                    maxValue={tableFilter.ontimeMax}
                    unitSuffix="%"
                    presets={[
                      {
                        key: "lt80",
                        label: "Abaixo de 80%",
                        active:
                          !tableFilter.ontimeMin &&
                          tableFilter.ontimeMax === "79.9",
                        onSelect: () =>
                          patchFilter(
                            !tableFilter.ontimeMin &&
                              tableFilter.ontimeMax === "79.9"
                              ? { ontimeMin: "", ontimeMax: "" }
                              : { ontimeMin: "", ontimeMax: "79.9" }
                          ),
                      },
                      {
                        key: "eq100",
                        label: "100% no prazo",
                        active:
                          tableFilter.ontimeMin === "100" &&
                          !tableFilter.ontimeMax,
                        onSelect: () =>
                          patchFilter(
                            tableFilter.ontimeMin === "100" &&
                              !tableFilter.ontimeMax
                              ? { ontimeMin: "", ontimeMax: "" }
                              : { ontimeMin: "100", ontimeMax: "" }
                          ),
                      },
                    ]}
                    onChangeRange={(ontimeMin, ontimeMax) =>
                      patchFilter({ ontimeMin, ontimeMax })
                    }
                  />
                </TableColumnHeader>
              </th>
            </tr>
          </thead>

          <tbody
            className={`divide-y divide-[#E5E8EC] tabular-nums transition-opacity duration-150 ${
              loadingInitial && items.length > 0 ? "opacity-60" : "opacity-100"
            }`}
          >
            {loadingInitial && items.length === 0 ? (
              [1, 2, 3, 4].map((r) => (
                <tr key={r}>
                  <td colSpan={5} className="py-2">
                    <div className="h-6 animate-pulse rounded-[6px] bg-[#F6F8F9]" />
                  </td>
                </tr>
              ))
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-[#8B93A4]">
                  <p>Nenhum cliente encontrado para os filtros aplicados.</p>
                  {isTableFiltered && (
                    <button
                      type="button"
                      onClick={() =>
                        setTableFilter(DEFAULT_CLIENTS_TABLE_FILTER)
                      }
                      className="mt-2 inline-flex items-center gap-1 font-medium text-[#1649FF] hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Limpar filtros da tabela</span>
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              items.map((client) => {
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
              })
            )}
          </tbody>
        </table>

        {(hasMore || loadingMore) && (
          <div
            ref={sentinelRef}
            className="py-2.5 text-center text-[11px] text-[#687082]"
          >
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
    </section>
  );
}

type SquadSortField =
  | "default"
  | "squad_name"
  | "total_deliveries"
  | "open_deliveries"
  | "currently_overdue"
  | "needs_reassignment"
  | "delivered_late_historical";

type SquadNumericMetric = Exclude<SquadSortField, "default" | "squad_name">;

interface SquadTableFilterState {
  sortBy: SquadSortField;
  sortDir: SortDirection;
  squadCsv: string;
  ranges: Record<SquadNumericMetric, { min: string; max: string }>;
}

const DEFAULT_SQUAD_TABLE_FILTER: SquadTableFilterState = {
  sortBy: "default",
  sortDir: "desc",
  squadCsv: "",
  ranges: {
    total_deliveries: { min: "", max: "" },
    open_deliveries: { min: "", max: "" },
    currently_overdue: { min: "", max: "" },
    needs_reassignment: { min: "", max: "" },
    delivered_late_historical: { min: "", max: "" },
  },
};

function matchesNumericRange(
  val: number,
  range: { min: string; max: string }
): boolean {
  if (range.min !== "" && val < Number(range.min)) return false;
  if (range.max !== "" && val > Number(range.max)) return false;
  return true;
}

function SquadWorkloadTableCard({
  rows,
  squadIdByName,
  onJumpToDeliveries,
}: {
  rows: SquadBreakdownItem[];
  squadIdByName: Map<string, string>;
  onJumpToDeliveries: (target: InsightJumpTarget) => void;
}) {
  const [filter, setFilter] = useState<SquadTableFilterState>(
    DEFAULT_SQUAD_TABLE_FILTER
  );

  const squadOptions = useMemo<SelectFilterOption[]>(
    () =>
      rows.map((sq) => ({
        value: sq.squad_name,
        label: sq.squad_name,
      })),
    [rows]
  );

  const selectedSquads = useMemo(
    () => splitCsvTokens(filter.squadCsv),
    [filter.squadCsv]
  );

  const hasRangeFilter = Object.values(filter.ranges).some(
    (r) => r.min !== "" || r.max !== ""
  );
  const isFiltered = selectedSquads.length > 0 || hasRangeFilter;

  const visibleRows = useMemo(() => {
    const filtered = rows.filter((row) => {
      if (
        selectedSquads.length > 0 &&
        !selectedSquads.includes(row.squad_name)
      ) {
        return false;
      }
      if (!matchesNumericRange(row.total_deliveries, filter.ranges.total_deliveries))
        return false;
      if (!matchesNumericRange(row.open_deliveries, filter.ranges.open_deliveries))
        return false;
      if (!matchesNumericRange(row.currently_overdue, filter.ranges.currently_overdue))
        return false;
      if (
        !matchesNumericRange(
          row.needs_reassignment,
          filter.ranges.needs_reassignment
        )
      )
        return false;
      if (
        !matchesNumericRange(
          row.delivered_late_historical,
          filter.ranges.delivered_late_historical
        )
      )
        return false;
      return true;
    });

    if (filter.sortBy === "default") {
      return filtered;
    }

    const sortField = filter.sortBy;
    const mult = filter.sortDir === "desc" ? -1 : 1;
    return [...filtered].sort((a, b) => {
      if (sortField === "squad_name") {
        return a.squad_name.localeCompare(b.squad_name, "pt-BR") * mult;
      }
      const diff = a[sortField] - b[sortField];
      if (diff !== 0) return diff * mult;
      return a.squad_name.localeCompare(b.squad_name, "pt-BR");
    });
  }, [rows, selectedSquads, filter]);

  const setMetricRange = (
    metric: SquadNumericMetric,
    min: string,
    max: string
  ) => {
    setFilter((prev) => ({
      ...prev,
      ranges: {
        ...prev.ranges,
        [metric]: { min, max },
      },
    }));
  };

  const bindSort =
    (field: Exclude<SquadSortField, "default">) =>
    (dir: SortDirection | null) => {
      setFilter((prev) => ({
        ...prev,
        sortBy: dir ? field : "default",
        sortDir: dir ?? "desc",
      }));
    };

  const sortFor = (
    field: Exclude<SquadSortField, "default">
  ): SortDirection | null =>
    filter.sortBy === field ? filter.sortDir : null;

  const renderMetricHeader = (metric: SquadNumericMetric, label: string) => {
    const r = filter.ranges[metric];
    const active = r.min !== "" || r.max !== "";
    return (
      <th key={metric} className="pb-2 text-right font-medium">
        <TableColumnHeader
          label={label}
          kind="number"
          align="right"
          width={244}
          sortDirection={sortFor(metric)}
          onSortChange={bindSort(metric)}
          isFiltered={active}
          onClearFilter={() => setMetricRange(metric, "", "")}
        >
          <NumberFilterBody
            minValue={r.min}
            maxValue={r.max}
            presets={[
              {
                key: "gt0",
                label: "Maior que 0",
                active: r.min === "1" && r.max === "",
                onSelect: () =>
                  r.min === "1" && r.max === ""
                    ? setMetricRange(metric, "", "")
                    : setMetricRange(metric, "1", ""),
              },
              {
                key: "eq0",
                label: "Igual a 0",
                active: r.min === "0" && r.max === "0",
                onSelect: () =>
                  r.min === "0" && r.max === "0"
                    ? setMetricRange(metric, "", "")
                    : setMetricRange(metric, "0", "0"),
              },
            ]}
            onChangeRange={(min, max) => setMetricRange(metric, min, max)}
          />
        </TableColumnHeader>
      </th>
    );
  };

  return (
    <section className="rounded-[10px] border border-[#E5E8EC] bg-white p-5 lg:col-span-7">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-[#23292E]">
            Carga operacional por Squad
          </h2>
          <p className="text-xs text-[#687082]">
            Clique na Squad para abrir as entregas ou nos cabeçalhos para
            filtrar e ordenar
          </p>
        </div>
        {(isFiltered || filter.sortBy !== "default") && (
          <button
            type="button"
            onClick={() => setFilter(DEFAULT_SQUAD_TABLE_FILTER)}
            className="inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 text-[11px] font-medium text-[#1649FF] hover:bg-[#EEF2FF]"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Resetar tabela</span>
          </button>
        )}
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#E5E8EC] text-[11px] font-medium text-[#687082]">
              <th className="pb-2 font-medium">
                <TableColumnHeader
                  label="Squad"
                  kind="category"
                  width={240}
                  sortDirection={sortFor("squad_name")}
                  onSortChange={bindSort("squad_name")}
                  isFiltered={selectedSquads.length > 0}
                  filterBadgeCount={selectedSquads.length}
                  onClearFilter={() =>
                    setFilter((prev) => ({ ...prev, squadCsv: "" }))
                  }
                >
                  <MultiSelectFilterBody
                    options={squadOptions}
                    selectedCsv={filter.squadCsv}
                    onChangeCsv={(squadCsv) =>
                      setFilter((prev) => ({ ...prev, squadCsv }))
                    }
                  />
                </TableColumnHeader>
              </th>
              {renderMetricHeader("total_deliveries", "Total")}
              {renderMetricHeader("open_deliveries", "Em aberto")}
              {renderMetricHeader("currently_overdue", "Atrasadas")}
              {renderMetricHeader("needs_reassignment", "Sem responsável")}
              {renderMetricHeader("delivered_late_historical", "Atraso hist.")}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E8EC] tabular-nums">
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-[#8B93A4]">
                  <p>Nenhuma Squad corresponde aos filtros aplicados.</p>
                  {isFiltered && (
                    <button
                      type="button"
                      onClick={() => setFilter(DEFAULT_SQUAD_TABLE_FILTER)}
                      className="mt-2 inline-flex items-center gap-1 font-medium text-[#1649FF] hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Limpar filtros da tabela</span>
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              visibleRows.map((sq) => {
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
                      sqKey ? "cursor-pointer hover:bg-[#F9FAFB]" : undefined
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
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function InsightsView({
  role,
  currentAssigneeId = null,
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

  const scopePills = useMemo(
    () =>
      buildActiveFilterPills(
        activeFilters,
        role,
        metadata,
        onChangeScopeFilter,
        { includeSearch: true, includeQuickFilter: false }
      ),
    [activeFilters, role, metadata, onChangeScopeFilter]
  );

  const squadIdByName = useMemo(
    () =>
      new Map(
        (metadata?.squads || []).map((sq) => [sq.name, String(sq.id)])
      ),
    [metadata?.squads]
  );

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

  const anomalyEntries = summary.import_batch
    ? Object.entries(summary.import_batch.anomalies_summary).sort(
        (a, b) => b[1] - a[1]
      )
    : [];

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <ScopeFilterPopoverButton
              role={role}
              currentAssigneeId={currentAssigneeId}
              metadata={metadata}
              values={activeFilters}
              onChange={onChangeScopeFilter}
              onReset={onResetScopeFilters}
              activeCount={scopePills.length}
              label="Filtrar painel"
            />

            {scopePills.length > 0 && (
              <button
                type="button"
                onClick={onResetScopeFilters}
                className="pressable inline-flex h-8.5 items-center gap-1 rounded-[8px] px-2.5 text-xs font-medium text-[#687082] hover:bg-white hover:text-[#23292E]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Limpar recorte</span>
              </button>
            )}
          </div>

          <span className="text-[11px] text-[#8B93A4]">
            Clique em qualquer barra, linha ou indicador para abrir as entregas
            correspondentes
          </span>
        </div>

        <ActiveFilterPills pills={scopePills} />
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
              const barColorClass =
                STATUS_DOT_CLASSES[st.status] || "bg-slate-400";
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
                        className={`h-2 w-2 rounded-full ${barColorClass}`}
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
                      className={`h-full rounded-full transition-opacity duration-150 group-hover:opacity-85 ${barColorClass}`}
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
          <SquadWorkloadTableCard
            rows={summary.by_squad}
            squadIdByName={squadIdByName}
            onJumpToDeliveries={onJumpToDeliveries}
          />
        )}
      </div>

      {isAnalyst && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <LazyClientsCard
            token={token}
            scopeQuery={scopeQuery}
            metadata={metadata}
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
