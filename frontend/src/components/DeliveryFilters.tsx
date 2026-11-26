"use client";

import React from "react";
import { RotateCcw, Search } from "lucide-react";
import type {
  MetadataResponse,
  QuickFilterKey,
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
  metadata: MetadataResponse | null;
  filters: FilterValues;
  onChange: (patch: Partial<FilterValues>) => void;
  onReset: () => void;
}

export function DeliveryFilters({
  role,
  metadata,
  filters,
  onChange,
  onReset,
}: DeliveryFiltersProps) {
  const hasActiveFilters =
    Boolean(filters.search.trim()) ||
    Boolean(filters.clientId) ||
    Boolean(filters.squadId) ||
    Boolean(filters.assigneeId) ||
    Boolean(filters.deliveryType) ||
    Boolean(filters.status) ||
    filters.quickFilter !== "all";

  const analystQuickPills: Array<{ key: QuickFilterKey; label: string }> = [
    { key: "all", label: "Todas" },
    { key: "overdue", label: "Em atraso agora" },
    { key: "delivered_late", label: "Entregues fora do prazo" },
    { key: "awaiting_client", label: "Aguardando cliente" },
    { key: "needs_reassignment", label: "Órfãs / Redistribuir" },
  ];

  const clientQuickPills: Array<{ key: QuickFilterKey; label: string }> = [
    { key: "all", label: "Todas as minhas entregas" },
    { key: "awaiting_client", label: "Aguardando minha ação" },
    { key: "overdue", label: "Em atraso" },
  ];

  const pills = role === "analyst" ? analystQuickPills : clientQuickPills;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
      <div
        className={`grid grid-cols-1 gap-2.5 ${
          role === "analyst"
            ? "md:grid-cols-3 lg:grid-cols-6"
            : "md:grid-cols-3"
        }`}
      >
        <div
          className={`relative ${
            role === "analyst" ? "md:col-span-3 lg:col-span-2" : ""
          }`}
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={filters.search}
            onChange={(e) => onChange({ search: e.target.value })}
            placeholder={
              role === "analyst"
                ? "Buscar por título, cliente, observação ou #ID..."
                : "Buscar entrega por título, subtipo ou #ID..."
            }
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/60 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>

        {role === "analyst" && (
          <>
            <select
              aria-label="Filtrar por cliente"
              value={filters.clientId}
              onChange={(e) => onChange({ clientId: e.target.value })}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Todos os clientes</option>
              {metadata?.clients.map((client) => (
                <option key={client.id} value={String(client.id)}>
                  {client.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por squad"
              value={filters.squadId}
              onChange={(e) => onChange({ squadId: e.target.value })}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Todas as squads</option>
              {metadata?.squads.map((squad) => (
                <option key={squad.id} value={String(squad.id)}>
                  {squad.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por responsável"
              value={filters.assigneeId}
              onChange={(e) => onChange({ assigneeId: e.target.value })}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Todos os responsáveis</option>
              {metadata?.assignees.map((assignee) => (
                <option key={assignee.id} value={String(assignee.id)}>
                  {assignee.name}
                  {!assignee.is_active ? " (Inativo)" : ""}
                </option>
              ))}
            </select>
          </>
        )}

        <div
          className={`grid gap-2.5 ${
            role === "analyst"
              ? "grid-cols-2 md:col-span-3 lg:col-span-1"
              : "grid-cols-2 md:col-span-2"
          }`}
        >
          <select
            aria-label="Filtrar por tipo de entrega"
            value={filters.deliveryType}
            onChange={(e) => onChange({ deliveryType: e.target.value })}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">Todos os tipos</option>
            {metadata?.delivery_types.map((dt) => (
              <option key={dt.key} value={dt.key}>
                {dt.label_pt}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por status"
            value={filters.status}
            onChange={(e) => onChange({ status: e.target.value })}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">Todos os status</option>
            {metadata?.statuses.map((st) => (
              <option key={st.key} value={st.key}>
                {st.label_pt}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {pills.map((pill) => {
            const active = filters.quickFilter === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() => onChange({ quickFilter: pill.key })}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  active
                    ? "bg-slate-900 text-white shadow-2xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-600 transition hover:bg-indigo-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Limpar filtros
          </button>
        )}
      </div>
    </div>
  );
}
