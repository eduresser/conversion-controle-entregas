"use client";

import React, { useState } from "react";
import {
  Check,
  Kanban,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Table2,
  UserCheck,
  X,
} from "lucide-react";
import { formatYearMonthPtBr, QUALITY_FLAG_METADATA } from "@/lib/labels";
import type {
  DeliveriesLayoutMode,
  MetadataResponse,
  TableColumnKey,
  UserRole,
} from "@/lib/types";
import { hasActiveScopeFilters, type FilterValues } from "@/lib/url-state";

export type { FilterValues };

interface DeliveryFiltersProps {
  role: UserRole;
  currentAssigneeId: number | null;
  metadata: MetadataResponse | null;
  values: FilterValues;
  layoutMode: DeliveriesLayoutMode;
  visibleColumns: TableColumnKey[];
  onChange: (next: Partial<FilterValues>) => void;
  onReset: () => void;
  onChangeLayoutMode: (mode: DeliveriesLayoutMode) => void;
  onToggleColumn: (col: TableColumnKey) => void;
}

const OPTIONAL_COLUMNS: Array<{
  key: TableColumnKey;
  label: string;
  analystOnly?: boolean;
}> = [
  { key: "client", label: "Cliente", analystOnly: true },
  { key: "type", label: "Tipo" },
  { key: "owner", label: "Responsável / Squad", analystOnly: true },
  { key: "requested_date", label: "Solicitação" },
  { key: "due_date", label: "Prazo & SLA" },
  { key: "status", label: "Etapa" },
  { key: "revisions", label: "Revisões" },
];

export function DeliveryFilters({
  role,
  currentAssigneeId,
  metadata,
  values,
  layoutMode,
  visibleColumns,
  onChange,
  onReset,
  onChangeLayoutMode,
  onToggleColumn,
}: DeliveryFiltersProps) {
  const [columnsOpen, setColumnsOpen] = useState(false);

  const isAnalyst = role === "analyst";
  const isMineActive =
    isAnalyst &&
    currentAssigneeId !== null &&
    (values.assigneeId === "me" ||
      values.assigneeId === String(currentAssigneeId));

  const resolvedSelectAssigneeValue =
    values.assigneeId === "me" && currentAssigneeId !== null
      ? String(currentAssigneeId)
      : values.assigneeId === "me"
        ? ""
        : values.assigneeId;

  const hasActiveFilters = hasActiveScopeFilters(values);

  const contextualChips: Array<{
    id: string;
    label: string;
    tone: "brand" | "warning";
    onClear: () => void;
  }> = [];

  if (values.requestedMonth) {
    contextualChips.push({
      id: "month",
      label: `Solicitadas em ${formatYearMonthPtBr(values.requestedMonth)}`,
      tone: "brand",
      onClear: () => onChange({ requestedMonth: "" }),
    });
  }

  if (values.quickFilter === "open") {
    contextualChips.push({
      id: "open",
      label: "Somente entregas em aberto",
      tone: "brand",
      onClear: () => onChange({ quickFilter: "all" }),
    });
  } else if (values.quickFilter === "delivered_on_time") {
    contextualChips.push({
      id: "delivered_on_time",
      label: "Aprovadas dentro do prazo",
      tone: "brand",
      onClear: () => onChange({ quickFilter: "all" }),
    });
  } else if (values.quickFilter === "has_quality_flags" && isAnalyst) {
    contextualChips.push({
      id: "has_quality_flags",
      label: "Com ressalvas de saneamento na origem",
      tone: "warning",
      onClear: () => onChange({ quickFilter: "all" }),
    });
  }

  if (values.qualityFlag && isAnalyst) {
    const flagMeta = QUALITY_FLAG_METADATA[values.qualityFlag];
    contextualChips.push({
      id: "quality_flag",
      label: `Ressalva: ${flagMeta?.label || values.qualityFlag}`,
      tone: "warning",
      onClear: () => onChange({ qualityFlag: "" }),
    });
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8B93A4]" />
            <input
              type="search"
              value={values.search}
              onChange={(e) => onChange({ search: e.target.value })}
              placeholder={
                isAnalyst
                  ? "Buscar #ID, entrega ou cliente..."
                  : "Buscar #ID ou entrega..."
              }
              aria-label="Buscar entregas"
              className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] bg-white pr-3 pl-8.5 text-xs text-[#23292E] placeholder:text-[#8B93A4] focus:border-[#1649FF] focus:outline-none"
            />
          </div>

          {isAnalyst && currentAssigneeId !== null && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  assigneeId: isMineActive ? "" : "me",
                })
              }
              className={`pressable inline-flex h-8.5 items-center gap-1.5 rounded-[8px] border px-2.5 text-xs font-medium ${
                isMineActive
                  ? "border-[#1649FF] bg-[#EEF2FF] text-[#1649FF]"
                  : "border-[#E5E8EC] bg-white text-[#404555] hover:bg-[#F9FAFB]"
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              Minhas entregas
            </button>
          )}

          {isAnalyst && (
            <select
              aria-label="Filtrar por cliente"
              value={values.clientId}
              onChange={(e) => onChange({ clientId: e.target.value })}
              className="h-8.5 max-w-[180px] rounded-[8px] border border-[#E5E8EC] bg-white px-2.5 text-xs text-[#404555] focus:border-[#1649FF] focus:outline-none"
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
              aria-label="Filtrar por squad"
              value={values.squadId}
              onChange={(e) => onChange({ squadId: e.target.value })}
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

          {isAnalyst && (
            <select
              aria-label="Filtrar por responsável"
              value={resolvedSelectAssigneeValue}
              onChange={(e) => onChange({ assigneeId: e.target.value })}
              className="h-8.5 max-w-[170px] rounded-[8px] border border-[#E5E8EC] bg-white px-2.5 text-xs text-[#404555] focus:border-[#1649FF] focus:outline-none"
            >
              <option value="">Todos os analistas</option>
              {(metadata?.assignees || []).map((assignee) => (
                <option key={assignee.id} value={String(assignee.id)}>
                  {assignee.name}
                  {!assignee.is_active ? " (Inativo)" : ""}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Filtrar por tipo de entrega"
            value={values.deliveryType}
            onChange={(e) => onChange({ deliveryType: e.target.value })}
            className="h-8.5 rounded-[8px] border border-[#E5E8EC] bg-white px-2.5 text-xs text-[#404555] focus:border-[#1649FF] focus:outline-none"
          >
            <option value="">Todos os tipos</option>
            {(metadata?.delivery_types || []).map((dt) => (
              <option key={dt.key} value={dt.key}>
                {dt.label_pt}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por etapa"
            value={values.status}
            onChange={(e) => onChange({ status: e.target.value })}
            className="h-8.5 rounded-[8px] border border-[#E5E8EC] bg-white px-2.5 text-xs text-[#404555] focus:border-[#1649FF] focus:outline-none"
          >
            <option value="">Todas as etapas</option>
            {(metadata?.statuses || []).map((st) => (
              <option key={st.key} value={st.key}>
                {st.label_pt}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onReset}
              className="pressable inline-flex h-8.5 items-center gap-1 rounded-[8px] px-2.5 text-xs font-medium text-[#687082] hover:bg-white hover:text-[#23292E]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Limpar
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {layoutMode === "table" && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setColumnsOpen((prev) => !prev)}
                className="pressable inline-flex h-8.5 items-center gap-1.5 rounded-[8px] border border-[#E5E8EC] bg-white px-2.5 text-xs font-medium text-[#404555] hover:bg-[#F9FAFB]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#687082]" />
                <span>Colunas</span>
              </button>

              {columnsOpen && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setColumnsOpen(false)}
                  />
                  <div className="modal-panel absolute right-0 z-30 mt-1.5 w-52 rounded-[10px] border border-[#E5E8EC] bg-white p-1.5 shadow-[0_12px_32px_rgba(14,14,16,0.12)]">
                    <p className="px-2 py-1 text-[11px] font-medium text-[#8B93A4]">
                      Colunas visíveis
                    </p>
                    {OPTIONAL_COLUMNS.filter(
                      (col) => !col.analystOnly || isAnalyst
                    ).map((col) => {
                      const checked = visibleColumns.includes(col.key);
                      return (
                        <button
                          key={col.key}
                          type="button"
                          onClick={() => onToggleColumn(col.key)}
                          className="flex w-full items-center justify-between rounded-[6px] px-2 py-1.5 text-left text-xs text-[#23292E] hover:bg-[#F6F8F9]"
                        >
                          <span>{col.label}</span>
                          {checked && (
                            <Check className="h-3.5 w-3.5 text-[#1649FF]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          <div
            className="inline-flex h-8.5 items-center rounded-[8px] border border-[#E5E8EC] bg-white p-0.5"
            role="group"
            aria-label="Modo de visualização"
          >
            <button
              type="button"
              onClick={() => onChangeLayoutMode("table")}
              className={`pressable inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium ${
                layoutMode === "table"
                  ? "bg-[#0E0E10] text-white"
                  : "text-[#687082] hover:text-[#23292E]"
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Tabela
            </button>
            <button
              type="button"
              onClick={() => onChangeLayoutMode("board")}
              className={`pressable inline-flex h-7 items-center gap-1.5 rounded-[6px] px-2.5 text-xs font-medium ${
                layoutMode === "board"
                  ? "bg-[#0E0E10] text-white"
                  : "text-[#687082] hover:text-[#23292E]"
              }`}
            >
              <Kanban className="h-3.5 w-3.5" />
              Quadro
            </button>
          </div>
        </div>
      </div>

      {contextualChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {contextualChips.map((chip) => (
            <span
              key={chip.id}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                chip.tone === "warning"
                  ? "border-amber-200 bg-amber-50/80 text-amber-900"
                  : "border-[#CDD9FF] bg-[#EEF2FF] text-[#1649FF]"
              }`}
            >
              <span>{chip.label}</span>
              <button
                type="button"
                onClick={chip.onClear}
                aria-label={`Remover filtro ${chip.label}`}
                className="rounded-full p-0.5 hover:bg-black/10"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
