"use client";

import React, { useMemo, useState } from "react";
import { AlertCircle, ExternalLink, X } from "lucide-react";
import { api } from "@/lib/api";
import {
  DELIVERY_TYPE_LABELS,
  STATUS_DOT_CLASSES,
  STATUS_LABELS,
  describeSlaSignal,
  formatShortDatePtBr,
  getDeliveryCode,
  getInitials,
  getTodayIsoDate,
  validateKanbanTransition,
} from "@/lib/labels";
import type { DeliveryItem, DeliveryStatus, UserRole } from "@/lib/types";

interface KanbanBoardProps {
  role: UserRole;
  token: string;
  referenceDate: string;
  items: DeliveryItem[];
  loading: boolean;
  selectedDeliveryId: number | null;
  onSelectDelivery: (deliveryId: number) => void;
  onBoardUpdated: () => void;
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
  token,
  referenceDate,
  items,
  loading,
  selectedDeliveryId,
  onSelectDelivery,
  onBoardUpdated,
}: KanbanBoardProps) {
  const isAnalyst = role === "analyst";
  const [showCancelled, setShowCancelled] = useState(false);
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<DeliveryStatus | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [submitModalItem, setSubmitModalItem] = useState<DeliveryItem | null>(
    null
  );
  const [submitUrl, setSubmitUrl] = useState("");
  const [submitComment, setSubmitComment] = useState("");
  const [submitSaving, setSubmitSaving] = useState(false);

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

  const handleDropOnColumn = async (targetStatus: DeliveryStatus) => {
    setDropTarget(null);
    if (!isAnalyst || draggedId === null) {
      return;
    }
    const item = items.find((d) => d.id === draggedId);
    setDraggedId(null);
    if (!item) {
      return;
    }

    const check = validateKanbanTransition(item, targetStatus);
    if (!check.allowed) {
      setFeedbackError(check.reason);
      return;
    }

    setFeedbackError(null);

    if (check.mode === "submit") {
      setSubmitModalItem(item);
      setSubmitUrl(item.delivery_url || "");
      setSubmitComment("");
      return;
    }

    setBusyId(item.id);
    if (check.mode === "resubmit_planning") {
      const res = await api.resubmitPlanning(
        token,
        item.id,
        { comment: "Planejamento reenviado pelo quadro Kanban." },
        referenceDate
      );
      setBusyId(null);
      if (!res.ok) {
        setFeedbackError(res.error);
        return;
      }
      onBoardUpdated();
      return;
    }

    const res = await api.updateDelivery(
      token,
      item.id,
      { status: targetStatus },
      referenceDate
    );
    setBusyId(null);
    if (!res.ok) {
      setFeedbackError(res.error);
      return;
    }
    onBoardUpdated();
  };

  const handleConfirmSubmitModal = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!submitModalItem) {
      return;
    }
    setSubmitSaving(true);
    const res = await api.submitDelivery(
      token,
      submitModalItem.id,
      {
        delivery_url: submitUrl.trim(),
        delivered_date: getTodayIsoDate(),
        comment: submitComment.trim() || null,
      },
      referenceDate
    );
    setSubmitSaving(false);
    if (!res.ok) {
      setFeedbackError(res.error);
      return;
    }
    setSubmitModalItem(null);
    onBoardUpdated();
  };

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
          {isAnalyst
            ? "Arraste os cartões entre etapas compatíveis ou clique para abrir os detalhes."
            : "Clique em qualquer cartão para acompanhar o histórico ou avaliar a entrega."}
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

      {feedbackError && (
        <div className="flex items-center justify-between gap-2 rounded-[8px] border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#DC2626]" />
            <span>{feedbackError}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedbackError(null)}
            className="rounded p-0.5 hover:bg-rose-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex gap-3 overflow-x-auto pb-2">
        {columns.map((statusKey) => {
          const colItems = grouped[statusKey] || [];
          const isOver = dropTarget === statusKey;
          return (
            <div
              key={statusKey}
              onDragOver={(e) => {
                if (!isAnalyst) return;
                e.preventDefault();
                if (dropTarget !== statusKey) {
                  setDropTarget(statusKey);
                }
              }}
              onDragLeave={() => {
                if (dropTarget === statusKey) {
                  setDropTarget(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                void handleDropOnColumn(statusKey);
              }}
              className={`flex min-h-[480px] w-[276px] shrink-0 flex-col rounded-[10px] border transition-colors ${
                isOver
                  ? "border-[#1649FF] bg-[#EEF2FF]/50"
                  : "border-[#E5E8EC] bg-[#F1F3F6]/70"
              }`}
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
                  const isBusy = busyId === item.id;
                  return (
                    <div
                      key={item.id}
                      draggable={isAnalyst && !isBusy}
                      onDragStart={() => setDraggedId(item.id)}
                      onDragEnd={() => {
                        setDraggedId(null);
                        setDropTarget(null);
                      }}
                      onClick={() => onSelectDelivery(item.id)}
                      className={`cursor-pointer rounded-[8px] border bg-white p-3 transition-colors ${
                        selected
                          ? "border-[#1649FF] ring-1 ring-[#1649FF]"
                          : "border-[#E5E8EC] hover:border-[#CFD5DE]"
                      } ${isBusy ? "opacity-50" : ""}`}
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
                            <a
                              href={item.delivery_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="text-[#8B93A4] hover:text-[#1649FF]"
                              title="Abrir link entregue"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </a>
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
                    </div>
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

      {submitModalItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setSubmitModalItem(null)}
        >
          <form
            onSubmit={handleConfirmSubmitModal}
            onClick={(e) => e.stopPropagation()}
            className="modal-panel w-full max-w-md rounded-[12px] border border-[#E5E8EC] bg-white p-5 shadow-[0_20px_50px_rgba(14,14,16,0.2)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-[#23292E]">
                  Enviar entregável para aprovação
                </h3>
                <p className="mt-0.5 text-xs text-[#687082]">
                  {submitModalItem.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubmitModalItem(null)}
                className="rounded p-1 text-[#687082] hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#23292E]">
                  Link do arquivo entregue *
                </label>
                <input
                  type="url"
                  required
                  value={submitUrl}
                  onChange={(e) => setSubmitUrl(e.target.value)}
                  placeholder="https://docs.google.com/..."
                  className="h-9 w-full rounded-[8px] border border-[#E5E8EC] px-3 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#23292E]">
                  Resumo para o cliente (opcional)
                </label>
                <textarea
                  rows={2}
                  value={submitComment}
                  onChange={(e) => setSubmitComment(e.target.value)}
                  placeholder="Contexto sobre o que foi produzido..."
                  className="w-full rounded-[8px] border border-[#E5E8EC] px-3 py-2 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSubmitModalItem(null)}
                className="rounded-[8px] border border-[#E5E8EC] px-3.5 py-2 text-xs font-medium text-[#404555] hover:bg-[#F6F8F9]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitSaving}
                className="pressable rounded-[8px] bg-[#1649FF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#123CE0] disabled:opacity-60"
              >
                {submitSaving ? "Enviando..." : "Confirmar envio"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
