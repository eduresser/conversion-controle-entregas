"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import {
  DELIVERY_TYPE_LABELS,
  STATUS_DOT_CLASSES,
  STATUS_LABELS,
  describeSlaSignal,
  formatShortDatePtBr,
  getDeliveryCode,
  getInitials,
} from "@/lib/labels";
import {
  mergeUniqueById,
  planWindowReload,
  resolveKanbanDrawerSelection,
} from "@/lib/lazy-list";
import type {
  DeliveryItem,
  DeliveryListQuery,
  DeliveryStatus,
  UserRole,
} from "@/lib/types";
import { useInfiniteScroll } from "@/lib/use-infinite-scroll";
import { splitCsvTokens } from "@/lib/url-state";

const KANBAN_BATCH_SIZE = 20;

const BOARD_COLUMNS: DeliveryStatus[] = [
  "pending_planning",
  "in_production",
  "pending_approval",
  "changes_requested",
  "approved",
];

const ALL_STATUSES: DeliveryStatus[] = [...BOARD_COLUMNS, "cancelled"];

interface ColumnState {
  items: DeliveryItem[];
  total: number;
  nextPage: number;
  loadingInitial: boolean;
  loadingMore: boolean;
}

function createInitialColumnsState(loadingInitial: boolean): Record<DeliveryStatus, ColumnState> {
  return {
    pending_planning: {
      items: [],
      total: 0,
      nextPage: 1,
      loadingInitial,
      loadingMore: false,
    },
    in_production: {
      items: [],
      total: 0,
      nextPage: 1,
      loadingInitial,
      loadingMore: false,
    },
    pending_approval: {
      items: [],
      total: 0,
      nextPage: 1,
      loadingInitial,
      loadingMore: false,
    },
    changes_requested: {
      items: [],
      total: 0,
      nextPage: 1,
      loadingInitial,
      loadingMore: false,
    },
    approved: {
      items: [],
      total: 0,
      nextPage: 1,
      loadingInitial,
      loadingMore: false,
    },
    cancelled: {
      items: [],
      total: 0,
      nextPage: 1,
      loadingInitial,
      loadingMore: false,
    },
  };
}

function isStatusCompatibleWithQuery(
  statusKey: DeliveryStatus,
  query: Omit<DeliveryListQuery, "page" | "page_size">
): boolean {
  if (query.status) {
    const allowed = splitCsvTokens(query.status);
    if (allowed.length > 0 && !allowed.includes(statusKey)) {
      return false;
    }
  }
  const isTerminal = statusKey === "approved" || statusKey === "cancelled";
  if (
    (query.open_only ||
      query.overdue_only ||
      query.on_track_only ||
      query.needs_reassignment_only) &&
    isTerminal
  ) {
    return false;
  }
  if (
    (query.delivered_late_only || query.delivered_on_time_only) &&
    statusKey !== "approved"
  ) {
    return false;
  }
  if (
    query.awaiting_client_only &&
    statusKey !== "pending_planning" &&
    statusKey !== "pending_approval"
  ) {
    return false;
  }
  return true;
}

interface KanbanColumnProps {
  statusKey: DeliveryStatus;
  state: ColumnState;
  isAnalyst: boolean;
  selectedDeliveryId: number | null;
  onSelectCard: (deliveryId: number, statusKey: DeliveryStatus) => void;
  onLoadMore: (statusKey: DeliveryStatus) => void;
}

function KanbanColumn({
  statusKey,
  state,
  isAnalyst,
  selectedDeliveryId,
  onSelectCard,
  onLoadMore,
}: KanbanColumnProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const selectedCardRef = useRef<HTMLButtonElement | null>(null);
  const hasMore = state.items.length < state.total;

  const handleLoadMore = useCallback(() => {
    onLoadMore(statusKey);
  }, [onLoadMore, statusKey]);

  const sentinelRef = useInfiniteScroll({
    hasMore,
    loading: state.loadingInitial || state.loadingMore,
    onLoadMore: handleLoadMore,
    rootRef: scrollRef,
    rootMargin: "180px",
  });

  useEffect(() => {
    if (selectedDeliveryId !== null && selectedCardRef.current) {
      selectedCardRef.current.scrollIntoView({ block: "nearest" });
    }
  }, [selectedDeliveryId]);

  return (
    <div className="flex h-[calc(100vh-290px)] min-h-[440px] max-h-[760px] w-[276px] shrink-0 flex-col rounded-[10px] border border-[#E5E8EC] bg-[#F1F3F6]/70">
      <div className="flex shrink-0 items-center justify-between border-b border-[#E5E8EC]/70 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              STATUS_DOT_CLASSES[statusKey] || "bg-slate-400"
            }`}
          />
          <span className="text-xs font-semibold text-[#23292E]">
            {STATUS_LABELS[statusKey]}
          </span>
        </div>
        <span
          title={
            hasMore
              ? `Exibindo ${state.items.length} de ${state.total} entregas`
              : `${state.total} entregas`
          }
          className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#687082] tabular-nums ring-1 ring-[#E5E8EC]"
        >
          {state.loadingInitial ? "…" : state.total}
        </span>
      </div>

      <div
        ref={scrollRef}
        className="flex-1 space-y-2 overflow-y-auto p-2 pt-2"
      >
        {state.loadingInitial && state.items.length === 0 ? (
          <div className="space-y-2">
            {[1, 2, 3].map((placeholder) => (
              <div
                key={placeholder}
                className="h-24 animate-pulse rounded-[8px] border border-[#E5E8EC] bg-white/80"
              />
            ))}
          </div>
        ) : (
          <>
            {state.items.map((item) => {
              const sla = describeSlaSignal(item);
              const selected = selectedDeliveryId === item.id;
              return (
                <button
                  key={item.id}
                  ref={selected ? selectedCardRef : null}
                  type="button"
                  onClick={() => onSelectCard(item.id, statusKey)}
                  className={`block w-full cursor-pointer rounded-[8px] border bg-white p-3 text-left transition-colors ${
                    selected
                      ? "border-[#1649FF] ring-1 ring-[#1649FF]"
                      : "border-[#E5E8EC] hover:border-[#CFD5DE]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#8B93A4]">
                    <span className="font-mono tabular-nums">
                      {getDeliveryCode(item.legacy_id, item.id)}
                    </span>
                    <span>
                      {DELIVERY_TYPE_LABELS[item.delivery_type] ||
                        item.delivery_type}
                    </span>
                  </div>

                  <p className="mt-1.5 line-clamp-2 text-xs font-medium leading-snug text-[#23292E]">
                    {item.title}
                  </p>

                  {isAnalyst && (
                    <p className="mt-1 truncate text-[11px] text-[#687082]">
                      {item.client_name}
                    </p>
                  )}

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#F1F3F6] pt-2">
                    <span
                      className={`text-[11px] tabular-nums ${
                        sla.tone === "danger"
                          ? "font-medium text-[#DC2626]"
                          : sla.tone === "warning"
                            ? "text-[#D97706]"
                            : sla.tone === "success"
                              ? "text-[#059669]"
                              : "text-[#687082]"
                      }`}
                    >
                      {item.due_date
                        ? `${formatShortDatePtBr(item.due_date)} · ${sla.label}`
                        : sla.label}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {item.delivery_url && (
                        <span
                          onClick={(e) => {
                            e.stopPropagation();
                            window.open(
                              item.delivery_url || "",
                              "_blank",
                              "noopener,noreferrer"
                            );
                          }}
                          className="text-[#8B93A4] hover:text-[#1649FF]"
                          title="Abrir link entregue"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </span>
                      )}
                      {isAnalyst && (
                        <span
                          title={
                            item.needs_reassignment
                              ? "Sem responsável ativo"
                              : item.assignee_name || "Sem responsável"
                          }
                          className={`flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-semibold ${
                            item.needs_reassignment
                              ? "bg-rose-100 text-[#DC2626]"
                              : "bg-[#F6F8F9] text-[#404555] ring-1 ring-[#E5E8EC]"
                          }`}
                        >
                          {item.needs_reassignment
                            ? "!"
                            : getInitials(item.assignee_name)}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}

            {!state.loadingInitial && state.items.length === 0 && (
              <div className="rounded-[8px] border border-dashed border-[#CFD5DE] px-3 py-8 text-center text-[11px] text-[#8B93A4]">
                Nenhuma entrega nesta etapa
              </div>
            )}

            {(hasMore || state.loadingMore) && (
              <div ref={sentinelRef} className="py-2 text-center">
                {state.loadingMore ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[#687082]">
                    <Loader2 className="h-3 w-3 animate-spin text-[#1649FF]" />
                    <span>Carregando mais...</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    className="text-[11px] font-medium text-[#687082] hover:text-[#1649FF] tabular-nums"
                  >
                    Exibindo {state.items.length} de {state.total} · Carregar mais
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

interface KanbanBoardProps {
  role: UserRole;
  token: string;
  baseQuery: Omit<DeliveryListQuery, "page" | "page_size">;
  refreshTick: number;
  selectedDeliveryId: number | null;
  onSelectDelivery: (deliveryId: number) => void;
  onOrderedIdsChange: (ids: number[]) => void;
  onAuthExpired: () => void;
  onError: (message: string | null) => void;
}

export function KanbanBoard({
  role,
  token,
  baseQuery,
  refreshTick,
  selectedDeliveryId,
  onSelectDelivery,
  onOrderedIdsChange,
  onAuthExpired,
  onError,
}: KanbanBoardProps) {
  const isAnalyst = role === "analyst";
  const [showCancelled, setShowCancelled] = useState(() =>
    splitCsvTokens(baseQuery.status).includes("cancelled")
  );
  const [columnsState, setColumnsState] = useState<
    Record<DeliveryStatus, ColumnState>
  >(() => createInitialColumnsState(true));
  const [activeColumnStatus, setActiveColumnStatus] =
    useState<DeliveryStatus | null>(null);

  const columnsStateRef = useRef(columnsState);
  columnsStateRef.current = columnsState;

  const loadingMoreGuardRef = useRef<Record<DeliveryStatus, boolean>>({
    pending_planning: false,
    in_production: false,
    pending_approval: false,
    changes_requested: false,
    approved: false,
    cancelled: false,
  });

  const queryCycleRef = useRef(0);
  const prevSignatureRef = useRef<string | null>(null);
  const prevRefreshTickRef = useRef<number>(refreshTick);

  useEffect(() => {
    if (splitCsvTokens(baseQuery.status).includes("cancelled")) {
      setShowCancelled(true);
    }
  }, [baseQuery.status]);

  const querySignature = useMemo(
    () => JSON.stringify(baseQuery),
    [baseQuery]
  );

  useEffect(() => {
    const isFilterChange = prevSignatureRef.current !== querySignature;
    const isSilentRefresh =
      !isFilterChange && prevRefreshTickRef.current !== refreshTick;

    prevSignatureRef.current = querySignature;
    prevRefreshTickRef.current = refreshTick;

    const cycleId = queryCycleRef.current + 1;
    queryCycleRef.current = cycleId;

    for (const st of ALL_STATUSES) {
      loadingMoreGuardRef.current[st] = false;
    }

    onError(null);

    if (isFilterChange) {
      const freshState = createInitialColumnsState(false);
      for (const st of ALL_STATUSES) {
        freshState[st].loadingInitial = isStatusCompatibleWithQuery(
          st,
          baseQuery
        );
      }
      setColumnsState(freshState);

      void Promise.all(
        ALL_STATUSES.map(async (statusKey) => {
          if (!isStatusCompatibleWithQuery(statusKey, baseQuery)) {
            return;
          }
          const res = await api.listDeliveries(token, {
            ...baseQuery,
            status: statusKey,
            page: 1,
            page_size: KANBAN_BATCH_SIZE,
          });
          if (queryCycleRef.current !== cycleId) {
            return;
          }
          if (!res.ok) {
            if (res.status === 401) {
              onAuthExpired();
              return;
            }
            onError(res.error);
            setColumnsState((prev) => ({
              ...prev,
              [statusKey]: {
                ...prev[statusKey],
                loadingInitial: false,
              },
            }));
            return;
          }
          setColumnsState((prev) => ({
            ...prev,
            [statusKey]: {
              items: res.data.items,
              total: res.data.total,
              nextPage: 2,
              loadingInitial: false,
              loadingMore: false,
            },
          }));
        })
      );
      return;
    }

    if (isSilentRefresh) {
      const snapshot = columnsStateRef.current;
      void Promise.all(
        ALL_STATUSES.map(async (statusKey) => {
          if (!isStatusCompatibleWithQuery(statusKey, baseQuery)) {
            setColumnsState((prev) => ({
              ...prev,
              [statusKey]: {
                items: [],
                total: 0,
                nextPage: 1,
                loadingInitial: false,
                loadingMore: false,
              },
            }));
            return;
          }

          const loadedCount = snapshot[statusKey].items.length;
          const reloadSpecs = planWindowReload(loadedCount, KANBAN_BATCH_SIZE);
          const responses = await Promise.all(
            reloadSpecs.map((spec) =>
              api.listDeliveries(token, {
                ...baseQuery,
                status: statusKey,
                page: spec.page,
                page_size: spec.pageSize,
              })
            )
          );

          if (queryCycleRef.current !== cycleId) {
            return;
          }

          let combined: DeliveryItem[] = [];
          let latestTotal = snapshot[statusKey].total;
          for (const res of responses) {
            if (!res.ok) {
              if (res.status === 401) {
                onAuthExpired();
                return;
              }
              onError(res.error);
              return;
            }
            latestTotal = res.data.total;
            combined = mergeUniqueById(combined, res.data.items, (d) => d.id);
          }

          const pagesCovered = Math.max(
            1,
            Math.ceil(combined.length / KANBAN_BATCH_SIZE)
          );
          setColumnsState((prev) => ({
            ...prev,
            [statusKey]: {
              items: combined,
              total: latestTotal,
              nextPage: pagesCovered + 1,
              loadingInitial: false,
              loadingMore: false,
            },
          }));
        })
      );
    }
  }, [
    querySignature,
    refreshTick,
    baseQuery,
    token,
    onAuthExpired,
    onError,
  ]);

  const loadMoreColumn = useCallback(
    async (statusKey: DeliveryStatus) => {
      if (loadingMoreGuardRef.current[statusKey]) {
        return;
      }
      const currentCol = columnsStateRef.current[statusKey];
      if (
        currentCol.loadingInitial ||
        currentCol.loadingMore ||
        currentCol.items.length >= currentCol.total
      ) {
        return;
      }

      const cycleAtStart = queryCycleRef.current;
      const pageToFetch = Math.max(
        currentCol.nextPage,
        Math.floor(currentCol.items.length / KANBAN_BATCH_SIZE) + 1
      );
      loadingMoreGuardRef.current[statusKey] = true;

      setColumnsState((prev) => ({
        ...prev,
        [statusKey]: {
          ...prev[statusKey],
          loadingMore: true,
        },
      }));

      const res = await api.listDeliveries(token, {
        ...baseQuery,
        status: statusKey,
        page: pageToFetch,
        page_size: KANBAN_BATCH_SIZE,
      });

      loadingMoreGuardRef.current[statusKey] = false;

      if (queryCycleRef.current !== cycleAtStart) {
        return;
      }

      if (!res.ok) {
        if (res.status === 401) {
          onAuthExpired();
          return;
        }
        onError(res.error);
        setColumnsState((prev) => ({
          ...prev,
          [statusKey]: {
            ...prev[statusKey],
            loadingMore: false,
          },
        }));
        return;
      }

      setColumnsState((prev) => {
        const existing = prev[statusKey];
        const mergedItems = mergeUniqueById(
          existing.items,
          res.data.items,
          (d) => d.id
        );
        return {
          ...prev,
          [statusKey]: {
            items: mergedItems,
            total: res.data.total,
            nextPage: pageToFetch + 1,
            loadingInitial: false,
            loadingMore: false,
          },
        };
      });
    },
    [baseQuery, token, onAuthExpired, onError]
  );

  const visibleColumns = useMemo<DeliveryStatus[]>(
    () => (showCancelled ? [...BOARD_COLUMNS, "cancelled"] : BOARD_COLUMNS),
    [showCancelled]
  );

  const drawerSelection = useMemo(
    () =>
      resolveKanbanDrawerSelection(
        columnsState,
        visibleColumns,
        selectedDeliveryId,
        activeColumnStatus
      ),
    [columnsState, visibleColumns, selectedDeliveryId, activeColumnStatus]
  );

  useEffect(() => {
    if (
      drawerSelection.activeStatus &&
      drawerSelection.activeStatus !== activeColumnStatus
    ) {
      setActiveColumnStatus(drawerSelection.activeStatus);
    }
    if (drawerSelection.activeStatus === "cancelled" && !showCancelled) {
      setShowCancelled(true);
    }
  }, [drawerSelection.activeStatus, activeColumnStatus, showCancelled]);

  useEffect(() => {
    onOrderedIdsChange(drawerSelection.orderedIds);
  }, [drawerSelection.orderedIds, onOrderedIdsChange]);

  useEffect(() => {
    if (drawerSelection.shouldPrefetchMore && drawerSelection.activeStatus) {
      void loadMoreColumn(drawerSelection.activeStatus);
    }
  }, [
    drawerSelection.shouldPrefetchMore,
    drawerSelection.activeStatus,
    loadMoreColumn,
  ]);

  const handleSelectCard = useCallback(
    (deliveryId: number, statusKey: DeliveryStatus) => {
      setActiveColumnStatus(statusKey);
      onSelectDelivery(deliveryId);
    },
    [onSelectDelivery]
  );

  const cancelledTotal = columnsState.cancelled.total;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#687082]">
        <span>
          As etapas avançam automaticamente conforme as ações de cada entrega.
          Role uma coluna para carregar mais cartões ou clique para abrir.
        </span>
        <label className="inline-flex cursor-pointer items-center gap-1.5 select-none">
          <input
            type="checkbox"
            checked={showCancelled}
            onChange={(e) => setShowCancelled(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-slate-300 accent-[#1649FF]"
          />
          <span className="tabular-nums">
            Mostrar canceladas (
            {columnsState.cancelled.loadingInitial ? "…" : cancelledTotal})
          </span>
        </label>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-2">
        {visibleColumns.map((statusKey) => (
          <KanbanColumn
            key={statusKey}
            statusKey={statusKey}
            state={columnsState[statusKey]}
            isAnalyst={isAnalyst}
            selectedDeliveryId={selectedDeliveryId}
            onSelectCard={handleSelectCard}
            onLoadMore={loadMoreColumn}
          />
        ))}
      </div>
    </div>
  );
}
