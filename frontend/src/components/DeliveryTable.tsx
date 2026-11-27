"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileWarning,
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
import type {
  AssigneeOption,
  DeliveryItem,
  DeliverySortBy,
  PaginatedDeliveriesResponse,
  SortDirection,
  TableColumnKey,
  UserRole,
} from "@/lib/types";

interface DeliveryTableProps {
  role: UserRole;
  token: string;
  data: PaginatedDeliveriesResponse | null;
  loading: boolean;
  assignees: AssigneeOption[];
  selectedDeliveryId: number | null;
  visibleColumns: TableColumnKey[];
  sortBy: DeliverySortBy;
  sortDir: SortDirection;
  pageSize: number;
  onChangeSort: (field: DeliverySortBy) => void;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: number) => void;
  onSelectDelivery: (deliveryId: number) => void;
  onBulkUpdated: () => void;
}

export function DeliveryTable({
  role,
  token,
  data,
  loading,
  assignees,
  selectedDeliveryId,
  visibleColumns,
  sortBy,
  sortDir,
  pageSize,
  onChangeSort,
  onChangePage,
  onChangePageSize,
  onSelectDelivery,
  onBulkUpdated,
}: DeliveryTableProps) {
  const isAnalyst = role === "analyst";
  const activeAssignees = useMemo(
    () => assignees.filter((item) => item.is_active),
    [assignees]
  );

  const [checkedIds, setCheckedIds] = useState<number[]>([]);
  const [bulkAssigneeId, setBulkAssigneeId] = useState<string>("");
  const [bulkComment, setBulkComment] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkFeedback, setBulkFeedback] = useState<string | null>(null);

  const items = data?.items || [];
  const pageItemIds = useMemo(() => items.map((d) => d.id), [items]);
  const validCheckedIds = useMemo(
    () => checkedIds.filter((id) => pageItemIds.includes(id)),
    [checkedIds, pageItemIds]
  );
  const orphanIdsOnPage = useMemo(
    () => items.filter((d) => d.needs_reassignment).map((d) => d.id),
    [items]
  );

  const allOnPageChecked =
    items.length > 0 && validCheckedIds.length === items.length;

  const toggleAllOnPage = () => {
    if (allOnPageChecked) {
      setCheckedIds([]);
    } else {
      setCheckedIds(pageItemIds);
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

  if (loading && !data) {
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

  if (!data || data.items.length === 0) {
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
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-[10px] border border-[#24262D] bg-[#0E0E10] px-3.5 py-2.5 text-xs text-white"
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

      <div className="overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E8EC] px-4 py-2.5 text-xs text-[#687082]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="tabular-nums">
              Mostrando{" "}
              <strong className="font-semibold text-[#23292E]">
                {items.length}
              </strong>{" "}
              de{" "}
              <strong className="font-semibold text-[#23292E]">
                {data.total}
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

          {isAnalyst && orphanIdsOnPage.length > 0 && validCheckedIds.length === 0 && (
            <button
              type="button"
              onClick={() => setCheckedIds(orphanIdsOnPage)}
              className="text-[11px] font-medium text-[#DC2626] hover:underline"
            >
              Selecionar {orphanIdsOnPage.length} sem responsável nesta página
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[#E5E8EC] bg-[#F9FAFB] text-[11px] font-medium text-[#687082]">
                {isAnalyst && (
                  <th scope="col" className="w-9 py-2.5 pl-4 pr-1">
                    <input
                      type="checkbox"
                      checked={allOnPageChecked}
                      onChange={toggleAllOnPage}
                      aria-label="Selecionar todas as entregas da página"
                      className="h-3.5 w-3.5 rounded border-slate-300 accent-[#1649FF]"
                    />
                  </th>
                )}
                <th scope="col" className="w-20 px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => onChangeSort("id")}
                    className="inline-flex items-center gap-1 font-medium hover:text-[#23292E]"
                  >
                    <span>ID</span>
                    {renderSortIcon("id")}
                  </button>
                </th>
                <th scope="col" className="min-w-[260px] px-3 py-2.5">
                  Entrega
                </th>
                {isAnalyst && showCol("client") && (
                  <th scope="col" className="px-3 py-2.5">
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
                  <th scope="col" className="px-3 py-2.5">
                    Tipo
                  </th>
                )}
                {isAnalyst && showCol("owner") && (
                  <th scope="col" className="px-3 py-2.5">
                    Responsável
                  </th>
                )}
                {showCol("requested_date") && (
                  <th scope="col" className="px-3 py-2.5">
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
                  <th scope="col" className="px-3 py-2.5">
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
                  <th scope="col" className="px-3 py-2.5">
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
                  <th scope="col" className="px-3 py-2.5 text-right">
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
                <th scope="col" className="w-24 py-2.5 pr-4 pl-2 text-right">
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

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E8EC] px-4 py-2.5 text-xs text-[#687082]">
          <div className="flex items-center gap-2">
            <span>Linhas:</span>
            <select
              aria-label="Itens por página"
              value={String(pageSize)}
              onChange={(e) => onChangePageSize(Number(e.target.value))}
              className="h-7 rounded-[6px] border border-[#E5E8EC] bg-white px-2 text-xs text-[#23292E]"
            >
              <option value="25">25</option>
              <option value="50">50</option>
              <option value="100">100</option>
            </select>
          </div>

          {data.total_pages > 1 && (
            <div className="flex items-center gap-2">
              <span className="tabular-nums">
                Página{" "}
                <strong className="font-semibold text-[#23292E]">
                  {data.page}
                </strong>{" "}
                de{" "}
                <strong className="font-semibold text-[#23292E]">
                  {data.total_pages}
                </strong>
              </span>
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => onChangePage(data.page - 1)}
                className="pressable inline-flex h-7 w-7 items-center justify-center rounded-[6px] border border-[#E5E8EC] bg-white text-[#23292E] hover:bg-[#F9FAFB] disabled:opacity-40"
                aria-label="Página anterior"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={data.page >= data.total_pages}
                onClick={() => onChangePage(data.page + 1)}
                className="pressable inline-flex h-7 w-7 items-center justify-center rounded-[6px] border border-[#E5E8EC] bg-white text-[#23292E] hover:bg-[#F9FAFB] disabled:opacity-40"
                aria-label="Próxima página"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
