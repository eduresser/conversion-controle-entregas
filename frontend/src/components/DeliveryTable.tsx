"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ExternalLink,
  FileWarning,
  Loader2,
  UserPlus,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  APPROVAL_LABELS,
  DELIVERY_TYPE_LABELS,
  STATUS_DOT_CLASSES,
  STATUS_LABELS,
  describeSlaSignal,
  formatDatePtBr,
  getDeliveryCode,
  getInitials,
} from "@/lib/labels";
import { mergeUniqueById, planWindowReload } from "@/lib/lazy-list";
import type {
  AssigneeOption,
  DeliveryItem,
  DeliveryListQuery,
  DeliverySortBy,
  SortDirection,
  TableColumnKey,
  UserRole,
} from "@/lib/types";
import { useInfiniteScroll } from "@/lib/use-infinite-scroll";

const TABLE_BATCH_SIZE = 30;

interface DeliveryTableProps {
  role: UserRole;
  token: string;
  baseQuery: Omit<DeliveryListQuery, "page" | "page_size">;
  refreshTick: number;
  assignees: AssigneeOption[];
  selectedDeliveryId: number | null;
  visibleColumns: TableColumnKey[];
  sortBy: DeliverySortBy;
  sortDir: SortDirection;
  onChangeSort: (field: DeliverySortBy) => void;
  onSelectDelivery: (deliveryId: number) => void;
  onOrderedIdsChange: (ids: number[]) => void;
  onBulkUpdated: () => void;
  onAuthExpired: () => void;
  onError: (message: string | null) => void;
}

export function DeliveryTable({
  role,
  token,
  baseQuery,
  refreshTick,
  assignees,
  selectedDeliveryId,
  visibleColumns,
  sortBy,
  sortDir,
  onChangeSort,
  onSelectDelivery,
  onOrderedIdsChange,
  onBulkUpdated,
  onAuthExpired,
  onError,
}: DeliveryTableProps) {
  const isAnalyst = role === "analyst";
  const activeAssignees = useMemo(
    () => assignees.filter((item) => item.is_active),
    [assignees]
  );

  const [items, setItems] = useState<DeliveryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [nextPage, setNextPage] = useState(1);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);

  const [checkedIds, setCheckedIds] = useState<number[]>([]);
  const [bulkAssigneeId, setBulkAssigneeId] = useState<string>("");
  const [bulkComment, setBulkComment] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkFeedback, setBulkFeedback] = useState<string | null>(null);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const totalRef = useRef(total);
  totalRef.current = total;
  const nextPageRef = useRef(nextPage);
  nextPageRef.current = nextPage;
  const loadingMoreGuardRef = useRef(false);
  const queryCycleRef = useRef(0);
  const prevSignatureRef = useRef<string | null>(null);
  const prevRefreshTickRef = useRef<number>(refreshTick);

  const querySignature = useMemo(
    () => JSON.stringify(baseQuery),
    [baseQuery]
  );

  useEffect(() => {
    const handleScroll = () => {
      setShowBackToTop(window.scrollY > 420);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    const isFilterChange = prevSignatureRef.current !== querySignature;
    const isSilentRefresh =
      !isFilterChange && prevRefreshTickRef.current !== refreshTick;

    prevSignatureRef.current = querySignature;
    prevRefreshTickRef.current = refreshTick;

    const cycleId = queryCycleRef.current + 1;
    queryCycleRef.current = cycleId;
    loadingMoreGuardRef.current = false;
    onError(null);

    if (isFilterChange) {
      setLoadingInitial(true);
      setLoadingMore(false);
      setCheckedIds([]);

      void api
        .listDeliveries(token, {
          ...baseQuery,
          page: 1,
          page_size: TABLE_BATCH_SIZE,
        })
        .then((res) => {
          if (queryCycleRef.current !== cycleId) {
            return;
          }
          setLoadingInitial(false);
          if (!res.ok) {
            if (res.status === 401) {
              onAuthExpired();
              return;
            }
            onError(res.error);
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
        TABLE_BATCH_SIZE
      );
      void Promise.all(
        reloadSpecs.map((spec) =>
          api.listDeliveries(token, {
            ...baseQuery,
            page: spec.page,
            page_size: spec.pageSize,
          })
        )
      ).then((responses) => {
        if (queryCycleRef.current !== cycleId) {
          return;
        }
        let combined: DeliveryItem[] = [];
        let latestTotal = totalRef.current;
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
          Math.ceil(combined.length / TABLE_BATCH_SIZE)
        );
        setItems(combined);
        setTotal(latestTotal);
        setNextPage(pagesCovered + 1);
      });
    }
  }, [
    querySignature,
    refreshTick,
    baseQuery,
    token,
    onAuthExpired,
    onError,
  ]);

  const loadMore = useCallback(async () => {
    if (
      loadingMoreGuardRef.current ||
      loadingInitial ||
      itemsRef.current.length >= totalRef.current
    ) {
      return;
    }

    const cycleAtStart = queryCycleRef.current;
    const pageToFetch = Math.max(
      nextPageRef.current,
      Math.floor(itemsRef.current.length / TABLE_BATCH_SIZE) + 1
    );

    loadingMoreGuardRef.current = true;
    setLoadingMore(true);

    const res = await api.listDeliveries(token, {
      ...baseQuery,
      page: pageToFetch,
      page_size: TABLE_BATCH_SIZE,
    });

    loadingMoreGuardRef.current = false;

    if (queryCycleRef.current !== cycleAtStart) {
      return;
    }

    setLoadingMore(false);
    if (!res.ok) {
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      onError(res.error);
      return;
    }

    setItems((prev) => mergeUniqueById(prev, res.data.items, (d) => d.id));
    setTotal(res.data.total);
    setNextPage(pageToFetch + 1);
  }, [baseQuery, loadingInitial, token, onAuthExpired, onError]);

  const hasMore = items.length < total;

  const sentinelRef = useInfiniteScroll({
    hasMore,
    loading: loadingInitial || loadingMore,
    onLoadMore: loadMore,
    rootMargin: "320px",
  });

  const loadedItemIds = useMemo(() => items.map((d) => d.id), [items]);

  useEffect(() => {
    onOrderedIdsChange(loadedItemIds);
  }, [loadedItemIds, onOrderedIdsChange]);

  useEffect(() => {
    if (selectedDeliveryId === null || !hasMore) {
      return;
    }
    const idx = loadedItemIds.indexOf(selectedDeliveryId);
    if (idx >= 0 && idx >= loadedItemIds.length - 2) {
      void loadMore();
    }
  }, [selectedDeliveryId, loadedItemIds, hasMore, loadMore]);

  const loadedIdSet = useMemo(() => new Set(loadedItemIds), [loadedItemIds]);
  const validCheckedIds = useMemo(
    () => checkedIds.filter((id) => loadedIdSet.has(id)),
    [checkedIds, loadedIdSet]
  );
  const orphanIdsLoaded = useMemo(
    () => items.filter((d) => d.needs_reassignment).map((d) => d.id),
    [items]
  );

  const allLoadedChecked =
    items.length > 0 && validCheckedIds.length === items.length;

  const toggleAllLoaded = () => {
    if (allLoadedChecked) {
      setCheckedIds([]);
    } else {
      setCheckedIds(loadedItemIds);
    }
  };

  const toggleOne = (id: number) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkReassign = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsedAssignee = Number(bulkAssigneeId);
    if (!parsedAssignee || validCheckedIds.length === 0) {
      return;
    }
    setBulkSaving(true);
    setBulkFeedback(null);
    const res = await api.bulkReassignDeliveries(token, {
      delivery_ids: validCheckedIds,
      assignee_id: parsedAssignee,
      comment: bulkComment.trim() || null,
    });
    setBulkSaving(false);
    if (!res.ok) {
      setBulkFeedback(res.error);
      return;
    }
    setCheckedIds([]);
    setBulkComment("");
    onBulkUpdated();
  };

  const showCol = (col: TableColumnKey) => visibleColumns.includes(col);

  const renderSortIcon = (field: DeliverySortBy) => {
    if (sortBy !== field) {
      return <ArrowUpDown className="h-3 w-3 text-[#8B93A4] opacity-60" />;
    }
    return sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3 text-[#1649FF]" />
    ) : (
      <ArrowDown className="h-3 w-3 text-[#1649FF]" />
    );
  };

  const stickyThClasses =
    "lg:sticky lg:top-[41px] lg:z-10 bg-[#F9FAFB] shadow-[inset_0_-1px_0_#E5E8EC]";

  if (loadingInitial && items.length === 0) {
    return (
      <div className="overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-white">
        <div className="space-y-px bg-[#F6F8F9]">
          {[1, 2, 3, 4, 5, 6, 7].map((row) => (
            <div key={row} className="h-13 animate-pulse bg-white" />
          ))}
        </div>
      </div>
    );
  }

  if (!loadingInitial && items.length === 0) {
    return (
      <div className="rounded-[10px] border border-[#E5E8EC] bg-white px-6 py-14 text-center">
        <p className="font-display text-sm font-semibold text-[#23292E]">
          Nenhuma entrega encontrada para este recorte
        </p>
        <p className="mt-1 text-xs text-[#687082]">
          Ajuste a busca ou limpe os filtros ativos para visualizar outras entregas.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {isAnalyst && validCheckedIds.length > 0 && (
        <form
          onSubmit={handleBulkReassign}
          className="sticky top-13 z-20 flex flex-wrap items-center justify-between gap-2.5 rounded-[10px] border border-[#24262D] bg-[#0E0E10] px-3.5 py-2.5 text-xs text-white shadow-md lg:top-2"
        >
          <div className="flex items-center gap-2">
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#1649FF] px-1.5 text-[11px] font-semibold tabular-nums">
              {validCheckedIds.length}
            </span>
            <span className="font-medium">
              {validCheckedIds.length === 1
                ? "entrega selecionada"
                : "entregas selecionadas"}
            </span>
            <button
              type="button"
              onClick={() => setCheckedIds([])}
              className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
              title="Limpar seleção"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              required
              aria-label="Selecionar novo responsável para lote"
              value={bulkAssigneeId}
              onChange={(e) => setBulkAssigneeId(e.target.value)}
              className="h-8 rounded-[6px] border border-[#24262D] bg-[#17181C] px-2.5 text-xs text-zinc-100 focus:border-[#1649FF] focus:outline-none"
            >
              <option value="">Redistribuir para...</option>
              {activeAssignees.map((a) => (
                <option key={a.id} value={String(a.id)}>
                  {a.name} {a.squad_name ? `· ${a.squad_name}` : ""}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={bulkComment}
              onChange={(e) => setBulkComment(e.target.value)}
              placeholder="Nota opcional..."
              className="h-8 w-44 rounded-[6px] border border-[#24262D] bg-[#17181C] px-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#1649FF] focus:outline-none"
            />
            <button
              type="submit"
              disabled={bulkSaving || !bulkAssigneeId}
              className="pressable inline-flex h-8 items-center gap-1.5 rounded-[6px] bg-[#1649FF] px-3 text-xs font-semibold text-white hover:bg-[#123CE0] disabled:opacity-50"
            >
              <UserPlus className="h-3.5 w-3.5" />
              {bulkSaving ? "Salvando..." : "Aplicar em lote"}
            </button>
          </div>
          {bulkFeedback && (
            <p className="w-full text-[11px] text-rose-400">{bulkFeedback}</p>
          )}
        </form>
      )}

      <div className="rounded-[10px] border border-[#E5E8EC] bg-white">
        <div className="sticky top-13 z-15 flex flex-wrap items-center justify-between gap-2 rounded-t-[10px] border-b border-[#E5E8EC] bg-white/95 px-4 py-2.5 text-xs text-[#687082] backdrop-blur lg:top-0">
          <div className="flex flex-wrap items-center gap-3">
            <span className="tabular-nums">
              Mostrando{" "}
              <strong className="font-semibold text-[#23292E]">
                {items.length}
              </strong>{" "}
              de{" "}
              <strong className="font-semibold text-[#23292E]">
                {total}
              </strong>{" "}
              entregas
            </span>
            {sortBy !== "priority" && (
              <button
                type="button"
                onClick={() => onChangeSort("priority")}
                className="text-[11px] font-medium text-[#1649FF] hover:underline"
              >
                Voltar à ordenação por prioridade
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isAnalyst &&
              orphanIdsLoaded.length > 0 &&
              validCheckedIds.length === 0 && (
                <button
                  type="button"
                  onClick={() => setCheckedIds(orphanIdsLoaded)}
                  className="text-[11px] font-medium text-[#DC2626] hover:underline tabular-nums"
                >
                  Selecionar {orphanIdsLoaded.length} sem responsável exibidas
                </button>
              )}

            {showBackToTop && (
              <button
                type="button"
                onClick={() =>
                  window.scrollTo({ top: 0, behavior: "smooth" })
                }
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#404555] hover:text-[#1649FF]"
              >
                <ArrowUp className="h-3 w-3" />
                <span>Voltar ao topo</span>
              </button>
            )}
          </div>
        </div>

        <div className="max-lg:overflow-x-auto">
          <table className="min-w-full border-collapse text-left">
            <thead>
              <tr className="text-[11px] font-medium text-[#687082]">
                {isAnalyst && (
                  <th
                    scope="col"
                    className={`w-9 py-2.5 pl-4 pr-1 ${stickyThClasses}`}
                  >
                    <input
                      type="checkbox"
                      checked={allLoadedChecked}
                      onChange={toggleAllLoaded}
                      aria-label="Selecionar todas as entregas exibidas"
                      className="h-3.5 w-3.5 rounded border-slate-300 accent-[#1649FF]"
                    />
                  </th>
                )}
                <th scope="col" className={`w-20 px-3 py-2.5 ${stickyThClasses}`}>
                  <button
                    type="button"
                    onClick={() => onChangeSort("id")}
                    className="inline-flex items-center gap-1 font-medium hover:text-[#23292E]"
                  >
                    <span>ID</span>
                    {renderSortIcon("id")}
                  </button>
                </th>
                <th
                  scope="col"
                  className={`min-w-[260px] px-3 py-2.5 ${stickyThClasses}`}
                >
                  Entrega
                </th>
                {isAnalyst && showCol("client") && (
                  <th scope="col" className={`px-3 py-2.5 ${stickyThClasses}`}>
                    <button
                      type="button"
                      onClick={() => onChangeSort("client")}
                      className="inline-flex items-center gap-1 font-medium hover:text-[#23292E]"
                    >
                      <span>Cliente</span>
                      {renderSortIcon("client")}
                    </button>
                  </th>
                )}
                {showCol("type") && (
                  <th scope="col" className={`px-3 py-2.5 ${stickyThClasses}`}>
                    Tipo
                  </th>
                )}
                {isAnalyst && showCol("owner") && (
                  <th scope="col" className={`px-3 py-2.5 ${stickyThClasses}`}>
                    Responsável
                  </th>
                )}
                {showCol("requested_date") && (
                  <th scope="col" className={`px-3 py-2.5 ${stickyThClasses}`}>
                    <button
                      type="button"
                      onClick={() => onChangeSort("requested_date")}
                      className="inline-flex items-center gap-1 font-medium hover:text-[#23292E]"
                    >
                      <span>Solicitação</span>
                      {renderSortIcon("requested_date")}
                    </button>
                  </th>
                )}
                {showCol("due_date") && (
                  <th scope="col" className={`px-3 py-2.5 ${stickyThClasses}`}>
                    <button
                      type="button"
                      onClick={() => onChangeSort("due_date")}
                      className="inline-flex items-center gap-1 font-medium hover:text-[#23292E]"
                    >
                      <span>Prazo</span>
                      {renderSortIcon("due_date")}
                    </button>
                  </th>
                )}
                {showCol("status") && (
                  <th scope="col" className={`px-3 py-2.5 ${stickyThClasses}`}>
                    <button
                      type="button"
                      onClick={() => onChangeSort("status")}
                      className="inline-flex items-center gap-1 font-medium hover:text-[#23292E]"
                    >
                      <span>Etapa</span>
                      {renderSortIcon("status")}
                    </button>
                  </th>
                )}
                {showCol("revisions") && (
                  <th
                    scope="col"
                    className={`px-3 py-2.5 text-right ${stickyThClasses}`}
                  >
                    <button
                      type="button"
                      onClick={() => onChangeSort("revisions")}
                      className="inline-flex items-center justify-end gap-1 font-medium hover:text-[#23292E]"
                    >
                      <span>Rev.</span>
                      {renderSortIcon("revisions")}
                    </button>
                  </th>
                )}
                <th
                  scope="col"
                  className={`w-24 py-2.5 pr-4 pl-2 text-right ${stickyThClasses}`}
                >
                  Ação
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8EC] text-[13px]">
              {items.map((item) => {
                const isSelected = selectedDeliveryId === item.id;
                const isChecked = validCheckedIds.includes(item.id);
                const sla = describeSlaSignal(item);
                const clientNeedsAction =
                  role === "client" &&
                  (item.status === "pending_planning" ||
                    item.status === "pending_approval");

                const hasPlanningStage =
                  item.planning_approval_status !== "not_applicable";
                const planningOk =
                  item.planning_approval_status === "approved" ||
                  item.planning_approval_status === "approved_with_caveats";
                const finalOk =
                  item.final_approval_status === "approved" ||
                  item.final_approval_status === "approved_with_caveats";

                return (
                  <tr
                    key={item.id}
                    onClick={() => onSelectDelivery(item.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[#EEF2FF]/70"
                        : "hover:bg-[#F9FAFB]"
                    }`}
                  >
                    {isAnalyst && (
                      <td
                        className="py-3 pl-4 pr-1 align-middle"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleOne(item.id)}
                          aria-label={`Selecionar entrega ${item.title}`}
                          className="h-3.5 w-3.5 rounded border-slate-300 accent-[#1649FF]"
                        />
                      </td>
                    )}

                    <td className="px-3 py-3 align-middle whitespace-nowrap">
                      <span className="font-mono text-xs text-[#687082] tabular-nums">
                        {getDeliveryCode(item.legacy_id, item.id)}
                      </span>
                    </td>

                    <td className="max-w-[340px] px-3 py-3 align-middle">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-medium text-[#23292E]">
                          {item.title}
                        </span>
                        {item.delivery_url && (
                          <a
                            href={item.delivery_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            title="Abrir entregável externo"
                            className="shrink-0 text-[#8B93A4] hover:text-[#1649FF]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                        {isAnalyst && item.quality_flags.length > 0 && (
                          <span
                            title={`${item.quality_flags.length} anotação(ões) de saneamento da origem`}
                            className="shrink-0 text-amber-500"
                          >
                            <FileWarning className="h-3.5 w-3.5" />
                          </span>
                        )}
                      </div>
                      {item.raw_subtype && (
                        <p className="mt-0.5 truncate text-[11px] text-[#8B93A4]">
                          {item.raw_subtype}
                        </p>
                      )}
                    </td>

                    {isAnalyst && showCol("client") && (
                      <td className="px-3 py-3 align-middle whitespace-nowrap text-xs text-[#404555]">
                        {item.client_name}
                      </td>
                    )}

                    {showCol("type") && (
                      <td className="px-3 py-3 align-middle whitespace-nowrap text-xs text-[#687082]">
                        {DELIVERY_TYPE_LABELS[item.delivery_type] ||
                          item.delivery_type}
                      </td>
                    )}

                    {isAnalyst && showCol("owner") && (
                      <td className="px-3 py-3 align-middle whitespace-nowrap">
                        {item.needs_reassignment ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#DC2626]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
                            {item.assignee_name
                              ? `${item.assignee_name} (Inativo)`
                              : "Sem responsável"}
                          </span>
                        ) : item.assignee_name ? (
                          <div className="flex items-center gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#F6F8F9] text-[10px] font-semibold text-[#404555] ring-1 ring-[#E5E8EC]">
                              {getInitials(item.assignee_name)}
                            </span>
                            <span className="text-xs text-[#404555]">
                              {item.assignee_name}
                            </span>
                            {item.squad_name && (
                              <span className="text-[11px] text-[#8B93A4]">
                                · {item.squad_name.replace("Squad ", "")}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-[#8B93A4]">—</span>
                        )}
                      </td>
                    )}

                    {showCol("requested_date") && (
                      <td className="px-3 py-3 align-middle whitespace-nowrap text-xs text-[#687082] tabular-nums">
                        {formatDatePtBr(item.requested_date)}
                      </td>
                    )}

                    {showCol("due_date") && (
                      <td className="px-3 py-3 align-middle whitespace-nowrap">
                        <div className="text-xs font-medium text-[#23292E] tabular-nums">
                          {formatDatePtBr(item.due_date)}
                        </div>
                        <div
                          className={`mt-0.5 text-[11px] tabular-nums ${
                            sla.tone === "danger"
                              ? "font-medium text-[#DC2626]"
                              : sla.tone === "warning"
                                ? "text-[#D97706]"
                                : sla.tone === "success"
                                  ? "text-[#059669]"
                                  : "text-[#8B93A4]"
                          }`}
                        >
                          {sla.label}
                        </div>
                      </td>
                    )}

                    {showCol("status") && (
                      <td className="px-3 py-3 align-middle whitespace-nowrap">
                        <div className="inline-flex items-center gap-2 text-xs font-medium text-[#23292E]">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              STATUS_DOT_CLASSES[item.status] || "bg-slate-400"
                            }`}
                          />
                          <span>{STATUS_LABELS[item.status] || item.status}</span>
                        </div>
                        <div
                          className="mt-1 flex items-center gap-1"
                          title={
                            hasPlanningStage
                              ? `Planejamento: ${APPROVAL_LABELS[item.planning_approval_status]} · Final: ${APPROVAL_LABELS[item.final_approval_status]}`
                              : `Entrega final: ${APPROVAL_LABELS[item.final_approval_status]}`
                          }
                        >
                          {hasPlanningStage && (
                            <span
                              className={`h-1 w-4 rounded-full ${
                                planningOk
                                  ? "bg-emerald-500"
                                  : item.planning_approval_status === "rejected"
                                    ? "bg-amber-500"
                                    : "bg-slate-200"
                              }`}
                            />
                          )}
                          <span
                            className={`h-1 w-4 rounded-full ${
                              finalOk
                                ? "bg-emerald-500"
                                : item.final_approval_status === "rejected"
                                  ? "bg-amber-500"
                                  : "bg-slate-200"
                            }`}
                          />
                        </div>
                      </td>
                    )}

                    {showCol("revisions") && (
                      <td className="px-3 py-3 text-right align-middle whitespace-nowrap text-xs text-[#687082] tabular-nums">
                        {item.revision_count !== null ? item.revision_count : "—"}
                      </td>
                    )}

                    <td className="py-3 pr-4 pl-2 text-right align-middle whitespace-nowrap">
                      {clientNeedsAction ? (
                        <span className="inline-flex items-center rounded-[6px] bg-[#1649FF] px-2.5 py-1 text-xs font-semibold text-white">
                          Avaliar
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-[#687082] hover:text-[#23292E]">
                          Abrir
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {(hasMore || loadingMore || items.length > TABLE_BATCH_SIZE) && (
          <div
            ref={sentinelRef}
            className="flex items-center justify-center rounded-b-[10px] border-t border-[#E5E8EC] bg-[#F9FAFB]/60 px-4 py-3 text-xs text-[#687082]"
          >
            {loadingMore ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1649FF]" />
                <span>Carregando mais entregas...</span>
              </span>
            ) : hasMore ? (
              <button
                type="button"
                onClick={() => void loadMore()}
                className="font-medium text-[#687082] hover:text-[#1649FF] tabular-nums"
              >
                Carregar mais entregas ({items.length} de {total})
              </button>
            ) : (
              <span className="tabular-nums">
                Todas as {total} entregas deste recorte foram exibidas
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
