"use client";

import React from "react";
import type {
  DashboardSummaryResponse,
  QuickFilterKey,
  UserRole,
} from "@/lib/types";

interface KpiCardsProps {
  role: UserRole;
  summary: DashboardSummaryResponse | null;
  loading: boolean;
  activeQuickFilter: QuickFilterKey;
  activeStatusFilter: string;
  onSelectQuickFilter: (filter: QuickFilterKey) => void;
  onSelectStatusFilter: (status: string) => void;
}

interface PulseItem {
  id: string;
  label: string;
  value: number;
  sublabel: string;
  active: boolean;
  tone: "neutral" | "danger" | "warning" | "brand" | "success";
  onClick: () => void;
}

export function KpiCards({
  role,
  summary,
  loading,
  activeQuickFilter,
  activeStatusFilter,
  onSelectQuickFilter,
  onSelectStatusFilter,
}: KpiCardsProps) {
  if (loading && !summary) {
    return (
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-[#E5E8EC] sm:grid-cols-5">
        {[1, 2, 3, 4, 5].map((item) => (
          <div key={item} className="h-18 animate-pulse bg-white p-3.5" />
        ))}
      </div>
    );
  }

  if (!summary) {
    return null;
  }

  const items: PulseItem[] =
    role === "analyst"
      ? [
          {
            id: "all",
            label: "Carteira filtrada",
            value: summary.total_deliveries,
            sublabel: `${summary.open_deliveries} em aberto`,
            active: activeQuickFilter === "all" && !activeStatusFilter,
            tone: "neutral",
            onClick: () => onSelectQuickFilter("all"),
          },
          {
            id: "overdue",
            label: "Em atraso agora",
            value: summary.currently_overdue,
            sublabel: "Vencidas e não concluídas",
            active: activeQuickFilter === "overdue",
            tone: summary.currently_overdue > 0 ? "danger" : "neutral",
            onClick: () =>
              onSelectQuickFilter(
                activeQuickFilter === "overdue" ? "all" : "overdue"
              ),
          },
          {
            id: "awaiting_client",
            label: "Aguardando cliente",
            value: summary.awaiting_client_action,
            sublabel: "Planejamento ou entrega",
            active: activeQuickFilter === "awaiting_client",
            tone: summary.awaiting_client_action > 0 ? "brand" : "neutral",
            onClick: () =>
              onSelectQuickFilter(
                activeQuickFilter === "awaiting_client" ? "all" : "awaiting_client"
              ),
          },
          {
            id: "needs_reassignment",
            label: "Sem responsável ativo",
            value: summary.needs_reassignment,
            sublabel: "Pendentes de redistribuição",
            active: activeQuickFilter === "needs_reassignment",
            tone: summary.needs_reassignment > 0 ? "danger" : "neutral",
            onClick: () =>
              onSelectQuickFilter(
                activeQuickFilter === "needs_reassignment"
                  ? "all"
                  : "needs_reassignment"
              ),
          },
          {
            id: "delivered_late",
            label: "Concluídas fora do prazo",
            value: summary.delivered_late_historical,
            sublabel: `${summary.approved_total} aprovadas no total`,
            active: activeQuickFilter === "delivered_late",
            tone: summary.delivered_late_historical > 0 ? "warning" : "neutral",
            onClick: () =>
              onSelectQuickFilter(
                activeQuickFilter === "delivered_late" ? "all" : "delivered_late"
              ),
          },
        ]
      : [
          {
            id: "client-all",
            label: "Total de entregas",
            value: summary.total_deliveries,
            sublabel: `${summary.open_deliveries} em andamento`,
            active: activeQuickFilter === "all" && !activeStatusFilter,
            tone: "neutral",
            onClick: () => onSelectQuickFilter("all"),
          },
          {
            id: "client-awaiting",
            label: "Para sua aprovação",
            value: summary.awaiting_client_action,
            sublabel: "Aguardando retorno",
            active: activeQuickFilter === "awaiting_client",
            tone: summary.awaiting_client_action > 0 ? "brand" : "neutral",
            onClick: () =>
              onSelectQuickFilter(
                activeQuickFilter === "awaiting_client" ? "all" : "awaiting_client"
              ),
          },
          {
            id: "client-production",
            label: "Em produção",
            value: summary.on_track_open,
            sublabel: "Dentro do prazo combinado",
            active: activeStatusFilter === "in_production",
            tone: "neutral",
            onClick: () =>
              onSelectStatusFilter(
                activeStatusFilter === "in_production" ? "" : "in_production"
              ),
          },
          {
            id: "client-overdue",
            label: "Em atraso",
            value: summary.currently_overdue,
            sublabel: "Acima da data prevista",
            active: activeQuickFilter === "overdue",
            tone: summary.currently_overdue > 0 ? "danger" : "neutral",
            onClick: () =>
              onSelectQuickFilter(
                activeQuickFilter === "overdue" ? "all" : "overdue"
              ),
          },
          {
            id: "client-approved",
            label: "Concluídas",
            value: summary.approved_total,
            sublabel:
              summary.on_time_rate_pct !== null
                ? `${summary.on_time_rate_pct}% entregues no prazo`
                : "Aprovadas pelo cliente",
            active: activeStatusFilter === "approved",
            tone: "success",
            onClick: () =>
              onSelectStatusFilter(
                activeStatusFilter === "approved" ? "" : "approved"
              ),
          },
        ];

  const getValueColor = (tone: PulseItem["tone"]) => {
    if (tone === "danger") return "text-[#DC2626]";
    if (tone === "warning") return "text-[#D97706]";
    if (tone === "brand") return "text-[#1649FF]";
    if (tone === "success") return "text-[#059669]";
    return "text-[#23292E]";
  };

  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-[#E5E8EC] sm:grid-cols-5">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={item.onClick}
          className={`pressable flex flex-col justify-between px-4 py-3 text-left last:col-span-2 sm:last:col-span-1 ${
            item.active
              ? "bg-[#EEF2FF]/75"
              : "bg-white hover:bg-[#F9FAFB]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[12px] font-medium text-[#687082]">
              {item.label}
            </span>
            {item.active && (
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#1649FF]" />
            )}
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span
              className={`font-display text-2xl font-semibold tracking-tight tabular-nums ${getValueColor(
                item.tone
              )}`}
            >
              {item.value}
            </span>
            <span className="truncate text-[11px] text-[#8B93A4]">
              {item.sublabel}
            </span>
          </div>
        </button>
      ))}
    </div>
  );
}
