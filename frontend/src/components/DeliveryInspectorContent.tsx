"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, FileWarning } from "lucide-react";
import {
  APPROVAL_LABELS,
  DELIVERY_TYPE_LABELS,
  QUALITY_FLAG_METADATA,
  STATUS_DOT_CLASSES,
  STATUS_LABELS,
  describeSlaSignal,
  formatDatePtBr,
  getDeliveryCode,
} from "@/lib/labels";
import type {
  DeliveryDetail,
  MetadataResponse,
  UserRole,
} from "@/lib/types";
import { ApprovalPanel } from "./ApprovalPanel";
import { TimelineList } from "./TimelineList";

interface DeliveryInspectorContentProps {
  role: UserRole;
  token: string;
  referenceDate: string;
  delivery: DeliveryDetail;
  metadata: MetadataResponse | null;
  onUpdated: (updated: DeliveryDetail) => void;
}

export function DeliveryInspectorContent({
  role,
  token,
  referenceDate,
  delivery,
  metadata,
  onUpdated,
}: DeliveryInspectorContentProps) {
  const isAnalyst = role === "analyst";
  const [auditOpen, setAuditOpen] = useState(false);

  const sla = describeSlaSignal(delivery);
  const clientMeta = metadata?.clients.find((c) => c.id === delivery.client_id);

  const planningDone =
    delivery.planning_approval_status === "approved" ||
    delivery.planning_approval_status === "approved_with_caveats" ||
    delivery.planning_approval_status === "not_applicable";

  const finalDone =
    delivery.final_approval_status === "approved" ||
    delivery.final_approval_status === "approved_with_caveats";

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-mono text-[#687082] tabular-nums">
            {getDeliveryCode(delivery.legacy_id, delivery.id)}
          </span>
          <span className="text-[#CFD5DE]">·</span>
          <span className="inline-flex items-center gap-1.5 font-medium text-[#23292E]">
            <span
              className={`h-2 w-2 rounded-full ${
                STATUS_DOT_CLASSES[delivery.status] || "bg-slate-400"
              }`}
            />
            {STATUS_LABELS[delivery.status] || delivery.status}
          </span>
          <span className="text-[#CFD5DE]">·</span>
          <span className="text-[#687082]">
            {DELIVERY_TYPE_LABELS[delivery.delivery_type] ||
              delivery.delivery_type}
            {delivery.raw_subtype ? ` (${delivery.raw_subtype})` : ""}
          </span>
          {sla.tone !== "neutral" && (
            <>
              <span className="text-[#CFD5DE]">·</span>
              <span
                className={`font-medium tabular-nums ${
                  sla.tone === "danger"
                    ? "text-[#DC2626]"
                    : sla.tone === "warning"
                      ? "text-[#D97706]"
                      : "text-[#059669]"
                }`}
              >
                {sla.label}
              </span>
            </>
          )}
        </div>

        <h2 className="mt-2 font-display text-lg font-semibold leading-snug text-[#23292E] sm:text-xl">
          {delivery.title}
        </h2>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#687082]">
          <span className="font-medium text-[#404555]">
            {delivery.client_name}
          </span>
          {clientMeta?.contract_due_day && (
            <span>SLA contratual dia {clientMeta.contract_due_day}</span>
          )}
          {clientMeta?.requires_legal_review && <span>Revisão Jurídico</span>}
          {clientMeta?.requires_po_review && <span>Revisão PO</span>}
          {delivery.squad_name && <span>· {delivery.squad_name}</span>}
          {isAnalyst && (
            <span>
              ·{" "}
              {delivery.needs_reassignment ? (
                <strong className="font-medium text-[#DC2626]">
                  {delivery.assignee_name
                    ? `${delivery.assignee_name} (Inativo)`
                    : "Sem responsável"}
                </strong>
              ) : (
                delivery.assignee_name || "Sem responsável"
              )}
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 rounded-[10px] border border-[#E5E8EC] bg-[#F9FAFB] p-3">
        <div>
          <div className="flex items-center gap-1.5">
            <span
              className={`h-1.5 flex-1 rounded-full ${
                planningDone
                  ? "bg-emerald-500"
                  : delivery.planning_approval_status === "rejected"
                    ? "bg-amber-500"
                    : delivery.status === "pending_planning"
                      ? "bg-[#1649FF]"
                      : "bg-slate-200"
              }`}
            />
          </div>
          <p className="mt-1.5 text-[11px] font-medium text-[#23292E]">
            Planejamento
          </p>
          <p className="text-[11px] text-[#687082]">
            {APPROVAL_LABELS[delivery.planning_approval_status] ||
              delivery.planning_approval_status}
          </p>
        </div>

        <div>
          <div className="flex items-center gap-1.5">
            <span
              className={`h-1.5 flex-1 rounded-full ${
                delivery.status === "approved" ||
                delivery.status === "pending_approval"
                  ? "bg-emerald-500"
                  : delivery.status === "in_production"
                    ? "bg-[#1649FF]"
                    : "bg-slate-200"
              }`}
            />
          </div>
          <p className="mt-1.5 text-[11px] font-medium text-[#23292E]">
            Produção
          </p>
          <p className="text-[11px] text-[#687082]">
            {delivery.status === "in_production"
              ? "Em andamento"
              : delivery.delivered_date
                ? `Enviada ${formatDatePtBr(delivery.delivered_date)}`
                : "Aguardando"}
          </p>
        </div>

        <div>
          <div className="flex items-center gap-1.5">
            <span
              className={`h-1.5 flex-1 rounded-full ${
                finalDone
                  ? "bg-emerald-500"
                  : delivery.final_approval_status === "rejected"
                    ? "bg-amber-500"
                    : delivery.status === "pending_approval"
                      ? "bg-[#1649FF]"
                      : "bg-slate-200"
              }`}
            />
          </div>
          <p className="mt-1.5 text-[11px] font-medium text-[#23292E]">
            Aprovação final
          </p>
          <p className="text-[11px] text-[#687082]">
            {APPROVAL_LABELS[delivery.final_approval_status] ||
              delivery.final_approval_status}
          </p>
        </div>
      </div>

      <ApprovalPanel
        role={role}
        token={token}
        referenceDate={referenceDate}
        delivery={delivery}
        metadata={metadata}
        onUpdated={onUpdated}
      />

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-[#E5E8EC] sm:grid-cols-4">
        <div className="bg-white px-3.5 py-2.5">
          <p className="text-[11px] text-[#8B93A4]">Solicitação</p>
          <p className="mt-0.5 text-xs font-medium text-[#23292E] tabular-nums">
            {formatDatePtBr(delivery.requested_date)}
          </p>
        </div>
        <div className="bg-white px-3.5 py-2.5">
          <p className="text-[11px] text-[#8B93A4]">Prazo previsto</p>
          <p className="mt-0.5 text-xs font-medium text-[#23292E] tabular-nums">
            {formatDatePtBr(delivery.due_date)}
          </p>
        </div>
        <div className="bg-white px-3.5 py-2.5">
          <p className="text-[11px] text-[#8B93A4]">Data de envio</p>
          <p className="mt-0.5 text-xs font-medium text-[#23292E] tabular-nums">
            {formatDatePtBr(delivery.delivered_date)}
          </p>
        </div>
        <div className="bg-white px-3.5 py-2.5">
          <p className="text-[11px] text-[#8B93A4]">Revisões</p>
          <p className="mt-0.5 text-xs font-medium text-[#23292E] tabular-nums">
            {delivery.revision_count !== null ? delivery.revision_count : "—"}
          </p>
        </div>
      </div>

      {isAnalyst && delivery.notes && (
        <div className="rounded-[10px] border border-[#E5E8EC] bg-white p-4">
          <h3 className="text-xs font-semibold text-[#23292E]">
            Observações internas da Agência
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#404555]">
            {delivery.notes}
          </p>
        </div>
      )}

      {isAnalyst && delivery.quality_flags.length > 0 && (
        <div className="overflow-hidden rounded-[10px] border border-amber-200/80 bg-amber-50/40">
          <button
            type="button"
            onClick={() => setAuditOpen((prev) => !prev)}
            className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-amber-900"
          >
            <span className="flex items-center gap-2">
              <FileWarning className="h-3.5 w-3.5 text-amber-600" />
              <span>
                Saneamento da planilha de origem ({delivery.quality_flags.length}
                )
              </span>
            </span>
            {auditOpen ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
          {auditOpen && (
            <div className="space-y-2 border-t border-amber-200/70 px-4 py-3 text-xs">
              {delivery.quality_flags.map((flag) => {
                const meta = QUALITY_FLAG_METADATA[flag];
                return (
                  <div key={flag}>
                    <p className="font-semibold text-amber-950">
                      {meta?.label || flag}
                    </p>
                    {meta?.description && (
                      <p className="text-[11px] text-amber-900/80">
                        {meta.description}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-[#23292E]">
            Histórico da entrega
          </h3>
          <span className="text-[11px] text-[#8B93A4] tabular-nums">
            {delivery.events.length}{" "}
            {delivery.events.length === 1 ? "registro" : "registros"}
          </span>
        </div>
        <TimelineList events={delivery.events} />
      </div>
    </div>
  );
}
