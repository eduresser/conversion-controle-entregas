"use client";

import React, { useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import {
  DELIVERY_TYPE_LABELS,
  STATUS_DOT_CLASSES,
  STATUS_LABELS,
  describeSlaSignal,
  formatShortDatePtBr,
  getDeliveryCode,
  getInitials,
} from "@/lib/labels";
import type { DeliveryItem, DeliveryStatus, UserRole } from "@/lib/types";

interface KanbanBoardProps {
  role: UserRole;
  items: DeliveryItem[];
  loading: boolean;
  selectedDeliveryId: number | null;
  onSelectDelivery: (deliveryId: number) => void;
}

const BOARD_COLUMNS: DeliveryStatus[] = [
  "pending_planning",
  "in_production",
  "pending_approval",
  "changes_requested",
  "approved",
];

export function KanbanBoard({
  role,
  items,
  loading,
  selectedDeliveryId,
  onSelectDelivery,
}: KanbanBoardProps) {
  const isAnalyst = role === "analyst";
  const [showCancelled, setShowCancelled] = useState(false);

  const columns = useMemo<DeliveryStatus[]>(
    () => (showCancelled ? [...BOARD_COLUMNS, "cancelled"] : BOARD_COLUMNS),
    [showCancelled]
  );

  const grouped = useMemo(() => {
    const map: Record<DeliveryStatus, DeliveryItem[]> = {
      pending_planning: [],
      in_production: [],
      pending_approval: [],
      changes_requested: [],
      approved: [],
      cancelled: [],
    };
    for (const item of items) {
      if (map[item.status]) {
        map[item.status].push(item);
      }
    }
    return map;
  }, [items]);

  if (loading && items.length === 0) {
    return (
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {[1, 2, 3, 4, 5].map((col) => (
          <div
            key={col}
            className="h-96 animate-pulse rounded-[10px] border border-[#E5E8EC] bg-white"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#687082]">
        <span>
          As etapas avançam automaticamente conforme as ações de cada entrega.
          Clique em um cartão para ver detalhes ou agir.
        </span>
        <label className="inline-flex cursor-pointer items-center gap-1.5 select-none">
          <input
            type="checkbox"
            checked={showCancelled}
            onChange={(e) => setShowCancelled(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-slate-300 accent-[#1649FF]"
          />
          <span>Mostrar canceladas ({grouped.cancelled.length})</span>
        </label>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-2">
        {columns.map((statusKey) => {
          const colItems = grouped[statusKey] || [];
          return (
            <div
              key={statusKey}
              className="flex min-h-[480px] w-[276px] shrink-0 flex-col rounded-[10px] border border-[#E5E8EC] bg-[#F1F3F6]/70"
            >
              <div className="flex items-center justify-between px-3 py-2.5">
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
                <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#687082] tabular-nums ring-1 ring-[#E5E8EC]">
                  {colItems.length}
                </span>
              </div>

              <div className="flex-1 space-y-2 p-2 pt-0.5">
                {colItems.map((item) => {
                  const sla = describeSlaSignal(item);
                  const selected = selectedDeliveryId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectDelivery(item.id)}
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

                {colItems.length === 0 && (
                  <div className="rounded-[8px] border border-dashed border-[#CFD5DE] px-3 py-8 text-center text-[11px] text-[#8B93A4]">
                    Nenhuma entrega nesta etapa
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
