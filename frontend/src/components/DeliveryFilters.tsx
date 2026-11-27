"use client";

import React, { useMemo, useState } from "react";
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
  TableColumnKey,
  UserRole,
} from "@/lib/types";
import {
  hasActiveScopeFilters,
  splitCsvTokens,
  toggleCsvToken,
  type FilterValues,
} from "@/lib/url-state";
import {
  ActiveFilterPills,
  ScopeFilterPopoverButton,
  buildActiveFilterPills,
} from "./ScopeFilterControls";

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

function isColumnFiltered(col: TableColumnKey, values: FilterValues): boolean {
  switch (col) {
    case "client":
      return Boolean(values.clientId);
    case "type":
      return Boolean(values.deliveryType);
    case "owner":
      return Boolean(values.assigneeId || values.squadId);
    case "requested_date":
      return Boolean(
        values.requestedMonth || values.requestedFrom || values.requestedTo
      );
    case "due_date":
      return Boolean(values.dueFrom || values.dueTo);
    case "status":
      return Boolean(values.status);
    case "revisions":
      return Boolean(values.revisionsMin || values.revisionsMax);
  }
}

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
  const assigneeTokens = useMemo(
    () => splitCsvTokens(values.assigneeId),
    [values.assigneeId]
  );

  const isMineActive =
    isAnalyst &&
    currentAssigneeId !== null &&
    (assigneeTokens.includes("me") ||
      (assigneeTokens.length === 1 &&
        assigneeTokens[0] === String(currentAssigneeId)));

  const hasActiveFilters = hasActiveScopeFilters(values);

  const pills = useMemo(
    () =>
      buildActiveFilterPills(values, role, metadata, onChange, {
        includeSearch: false,
        includeQuickFilter: true,
      }),
    [values, role, metadata, onChange]
  );

  const hiddenFilteredCount = useMemo(
    () =>
      OPTIONAL_COLUMNS.filter(
        (col) =>
          (!col.analystOnly || isAnalyst) &&
          !visibleColumns.includes(col.key) &&
          isColumnFiltered(col.key, values)
      ).length,
    [isAnalyst, visibleColumns, values]
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-68">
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
              onClick={() => {
                if (
                  assigneeTokens.length === 1 &&
                  assigneeTokens[0] === String(currentAssigneeId)
                ) {
                  onChange({ assigneeId: "" });
                  return;
                }
                onChange({
                  assigneeId: toggleCsvToken(values.assigneeId, "me"),
                });
              }}
              className={`pressable inline-flex h-8.5 items-center gap-1.5 rounded-[8px] border px-2.5 text-xs font-medium ${
                isMineActive
                  ? "border-[#1649FF] bg-[#EEF2FF] text-[#1649FF]"
                  : "border-[#E5E8EC] bg-white text-[#404555] hover:bg-[#F9FAFB]"
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              <span>Minhas entregas</span>
            </button>
          )}

          {layoutMode === "board" && (
            <ScopeFilterPopoverButton
              role={role}
              currentAssigneeId={currentAssigneeId}
              metadata={metadata}
              values={values}
              onChange={onChange}
              onReset={onReset}
              activeCount={pills.length}
            />
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onReset}
              className="pressable inline-flex h-8.5 items-center gap-1 rounded-[8px] px-2.5 text-xs font-medium text-[#687082] hover:bg-white hover:text-[#23292E]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Limpar</span>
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
                {hiddenFilteredCount > 0 && (
                  <span
                    title={`${hiddenFilteredCount} coluna(s) oculta(s) com filtro ativo`}
                    className="h-1.5 w-1.5 rounded-full bg-[#1649FF]"
                  />
                )}
              </button>

              {columnsOpen && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setColumnsOpen(false)}
                  />
                  <div className="column-popover absolute right-0 z-30 mt-1.5 w-56 rounded-[10px] border border-[#E5E8EC] bg-white p-1.5 shadow-[0_12px_32px_rgba(14,14,16,0.12)]">
                    <p className="px-2 py-1 text-[11px] font-medium text-[#8B93A4]">
                      Colunas visíveis
                    </p>
                    {OPTIONAL_COLUMNS.filter(
                      (col) => !col.analystOnly || isAnalyst
                    ).map((col) => {
                      const checked = visibleColumns.includes(col.key);
                      const colFiltered = isColumnFiltered(col.key, values);
                      return (
                        <button
                          key={col.key}
                          type="button"
                          onClick={() => onToggleColumn(col.key)}
                          className="flex w-full items-center justify-between rounded-[6px] px-2 py-1.5 text-left text-xs text-[#23292E] hover:bg-[#F6F8F9]"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <span>{col.label}</span>
                            {colFiltered && (
                              <span
                                title="Filtro ativo nesta coluna"
                                className="h-1.5 w-1.5 rounded-full bg-[#1649FF]"
                              />
                            )}
                          </span>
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
              <span>Tabela</span>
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
              <span>Quadro</span>
            </button>
          </div>
        </div>
      </div>

      <ActiveFilterPills pills={pills} />
    </div>
  );
}
