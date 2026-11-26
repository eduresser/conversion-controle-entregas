"use client";

import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  History,
  Inbox,
  UserX,
} from "lucide-react";
import { formatDatePtBr, getSquadBadgeClasses } from "@/lib/labels";
import type {
  DashboardSummaryResponse,
  QuickFilterKey,
  UserRole,
} from "@/lib/types";

interface KpiCardsProps {
  summary: DashboardSummaryResponse | null;
  loading: boolean;
  role: UserRole;
  activeQuickFilter: QuickFilterKey;
  onSelectQuickFilter: (filter: QuickFilterKey) => void;
  onFilterStatusApproved?: () => void;
}

export function KpiCards({
  summary,
  loading,
  role,
  activeQuickFilter,
  onSelectQuickFilter,
  onFilterStatusApproved,
}: KpiCardsProps) {
  if (loading && !summary) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div
            key={idx}
            className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white p-4"
          />
        ))}
      </div>
    );
  }

  if (!summary) {
    return null;
  }

  const toggleFilter = (target: QuickFilterKey) => {
    if (target === "all") {
      onSelectQuickFilter("all");
      return;
    }
    onSelectQuickFilter(activeQuickFilter === target ? "all" : target);
  };

  if (role === "client") {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => toggleFilter("all")}
          className={`group rounded-xl border p-4 text-left transition ${
            activeQuickFilter === "all"
              ? "border-indigo-600 bg-white ring-2 ring-indigo-600/15"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Total de Entregas
            </span>
            <FileSpreadsheet className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {summary.total_deliveries}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary.open_deliveries} em andamento
          </p>
        </button>

        <div className="rounded-xl border border-slate-200 bg-white p-4 text-left">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-700">
              Em Produção / No Prazo
            </span>
            <Clock className="h-4 w-4 text-sky-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {summary.on_track_open}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Dentro do cronograma acordado
          </p>
        </div>

        <button
          type="button"
          onClick={() => toggleFilter("awaiting_client")}
          className={`group rounded-xl border p-4 text-left transition ${
            activeQuickFilter === "awaiting_client"
              ? "border-violet-600 bg-violet-50/40 ring-2 ring-violet-600/20"
              : "border-violet-200 bg-white hover:border-violet-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-violet-700">
              Aguardando Sua Aprovação
            </span>
            <Inbox className="h-4 w-4 text-violet-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-violet-700 tabular-nums">
            {summary.awaiting_client_action}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Planejamento ou entrega final
          </p>
        </button>

        <button
          type="button"
          onClick={() => toggleFilter("overdue")}
          className={`group rounded-xl border p-4 text-left transition ${
            activeQuickFilter === "overdue"
              ? "border-rose-600 bg-rose-50/40 ring-2 ring-rose-600/20"
              : "border-slate-200 bg-white hover:border-rose-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-700">
              Em Atraso
            </span>
            <AlertTriangle className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-rose-700 tabular-nums">
            {summary.currently_overdue}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Ref.: {formatDatePtBr(summary.reference_date)}
          </p>
        </button>

        <button
          type="button"
          onClick={onFilterStatusApproved}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-emerald-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-700">
              Concluídas
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-emerald-700 tabular-nums">
            {summary.approved_total}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Entregas homologadas
          </p>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => toggleFilter("all")}
          className={`group rounded-xl border p-4 text-left transition ${
            activeQuickFilter === "all"
              ? "border-indigo-600 bg-white ring-2 ring-indigo-600/15"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">
              Carteira Total
            </span>
            <FileSpreadsheet className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {summary.total_deliveries}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            <strong className="font-semibold text-slate-700">
              {summary.open_deliveries}
            </strong>{" "}
            em aberto · {summary.approved_total} aprovadas
          </p>
        </button>

        <button
          type="button"
          onClick={() => toggleFilter("overdue")}
          className={`group rounded-xl border p-4 text-left transition ${
            activeQuickFilter === "overdue"
              ? "border-rose-600 bg-rose-50/50 ring-2 ring-rose-600/20"
              : "border-rose-200/90 bg-white hover:border-rose-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-700">
              Em Atraso Agora
            </span>
            <AlertTriangle className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-rose-700 tabular-nums">
            {summary.currently_overdue}
          </p>
          <p className="mt-1 text-xs text-slate-600 tabular-nums">
            Abertas vencidas em {formatDatePtBr(summary.reference_date)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => toggleFilter("delivered_late")}
          className={`group rounded-xl border p-4 text-left transition ${
            activeQuickFilter === "delivered_late"
              ? "border-amber-600 bg-amber-50/50 ring-2 ring-amber-600/20"
              : "border-amber-200/90 bg-white hover:border-amber-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-800">
              Atraso Histórico
            </span>
            <History className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-amber-700 tabular-nums">
            {summary.delivered_late_historical}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Concluídas fora do prazo previsto
          </p>
        </button>

        <button
          type="button"
          onClick={() => toggleFilter("awaiting_client")}
          className={`group rounded-xl border p-4 text-left transition ${
            activeQuickFilter === "awaiting_client"
              ? "border-violet-600 bg-violet-50/50 ring-2 ring-violet-600/20"
              : "border-slate-200 bg-white hover:border-violet-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-violet-700">
              Aguardando Cliente
            </span>
            <Inbox className="h-4 w-4 text-violet-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-violet-700 tabular-nums">
            {summary.awaiting_client_action}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Em planejamento ou entrega final
          </p>
        </button>

        <button
          type="button"
          onClick={() => toggleFilter("needs_reassignment")}
          className={`group rounded-xl border p-4 text-left transition ${
            activeQuickFilter === "needs_reassignment"
              ? "border-rose-700 bg-rose-50/60 ring-2 ring-rose-600/25"
              : "border-slate-200 bg-white hover:border-rose-300"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">
              Sem Responsável Ativo
            </span>
            <UserX className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {summary.needs_reassignment}
          </p>
          <p className="mt-1 text-xs text-rose-700">
            Órfãs p/ redistribuir (Bruno inativo)
          </p>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Star Schema · Desempenho por Squad
            </h3>
            <span className="text-[11px] text-slate-400">
              Abertas / Atraso atual / Atraso histórico
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {summary.by_squad
              .filter((sq) => sq.total_deliveries > 0)
              .map((sq) => (
                <div
                  key={sq.squad_name}
                  className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${getSquadBadgeClasses(
                        sq.squad_name
                      )}`}
                    >
                      {sq.squad_name}
                    </span>
                    <span className="text-xs font-bold text-slate-800 tabular-nums">
                      {sq.total_deliveries}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 tabular-nums">
                    <span>{sq.open_deliveries} abertas</span>
                    <span className="text-rose-700 font-medium">
                      {sq.currently_overdue} venc.
                    </span>
                    <span className="text-amber-700">
                      {sq.delivered_late_historical} hist.
                    </span>
                  </div>
                </div>
              ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Star Schema · Volume por Tipo de Entrega
            </h3>
            <span className="text-[11px] text-slate-400">
              Total / Em atraso agora / Concluídas c/ atraso
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {summary.by_delivery_type.map((dt) => (
              <div
                key={dt.delivery_type}
                className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">
                    {dt.label_pt}
                  </span>
                  <span className="text-xs font-bold text-slate-900 tabular-nums">
                    {dt.total_deliveries}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 tabular-nums">
                  <span>{dt.open_deliveries} abertas</span>
                  <span className="text-rose-700 font-medium">
                    {dt.currently_overdue} venc.
                  </span>
                  <span className="text-amber-700">
                    {dt.delivered_late_historical} hist.
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
