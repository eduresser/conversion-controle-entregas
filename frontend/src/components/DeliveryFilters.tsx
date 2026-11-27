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
} from "lucide-react";
import type {
  DeliveriesLayoutMode,
  MetadataResponse,
  QuickFilterKey,
  TableColumnKey,
  UserRole,
} from "@/lib/types";

export interface FilterValues {
  search: string;
  clientId: string;
  squadId: string;
  assigneeId: string;
  deliveryType: string;
  status: string;
  quickFilter: QuickFilterKey;
}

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
    values.assigneeId === String(currentAssigneeId);

  const hasActiveFilters = Boolean(
    values.search.trim() ||
      values.clientId ||
      values.squadId ||
      values.assigneeId ||
      values.deliveryType ||
      values.status ||
      values.quickFilter !== "all"
  );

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
                  assigneeId: isMineActive ? "" : String(currentAssigneeId),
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
            </select>
          )}

          {isAnalyst && (
            <select
              aria-label="Filtrar por responsável"
              value={values.assigneeId}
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

      {values.quickFilter === "has_quality_flags" && isAnalyst && (
        <div className="flex items-center justify-between rounded-[8px] border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-xs text-amber-900">
          <span>
            Exibindo apenas registros com anotações de saneamento da planilha
            histórica.
          </span>
          <button
            type="button"
            onClick={() => onChange({ quickFilter: "all" })}
            className="font-medium underline"
          >
            Ver todas
          </button>
        </div>
      )}
    </div>
  );
}
