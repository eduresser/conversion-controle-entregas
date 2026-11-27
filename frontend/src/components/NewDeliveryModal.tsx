"use client";

import React, { useMemo, useState } from "react";
import { AlertCircle, X } from "lucide-react";
import { api } from "@/lib/api";
import { getTodayIsoDate } from "@/lib/labels";
import type {
  DeliveryDetail,
  DeliveryType,
  MetadataResponse,
} from "@/lib/types";

interface NewDeliveryModalProps {
  isOpen: boolean;
  token: string;
  referenceDate: string;
  metadata: MetadataResponse | null;
  onClose: () => void;
  onCreated: (delivery: DeliveryDetail) => void;
}

function addDaysIso(baseIso: string, days: number): string {
  const parts = baseIso.split("-").map(Number);
  if (parts.length !== 3) {
    return baseIso;
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
  return dt.toISOString().slice(0, 10);
}

export function NewDeliveryModal({
  isOpen,
  token,
  referenceDate,
  metadata,
  onClose,
  onCreated,
}: NewDeliveryModalProps) {
  const today = useMemo(() => getTodayIsoDate(), []);

  const [clientId, setClientId] = useState("");
  const [deliveryType, setDeliveryType] = useState<DeliveryType>("content");
  const [rawSubtype, setRawSubtype] = useState("");
  const [title, setTitle] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [squadId, setSquadId] = useState("");
  const [requestedDate, setRequestedDate] = useState(today);
  const [dueDate, setDueDate] = useState(() => addDaysIso(today, 7));
  const [deliveryUrl, setDeliveryUrl] = useState("");
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeAssignees = useMemo(
    () => (metadata?.assignees || []).filter((item) => item.is_active),
    [metadata]
  );

  const selectedClient = useMemo(
    () =>
      (metadata?.clients || []).find((item) => String(item.id) === clientId) ||
      null,
    [metadata, clientId]
  );

  if (!isOpen) {
    return null;
  }

  const handleAssigneeChange = (nextId: string) => {
    setAssigneeId(nextId);
    const chosen = activeAssignees.find((item) => String(item.id) === nextId);
    if (chosen?.squad_id) {
      setSquadId(String(chosen.squad_id));
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!clientId) {
      setErrorMessage("Selecione o cliente da entrega.");
      return;
    }
    if (title.trim().length < 2) {
      setErrorMessage("Informe um título válido para a entrega.");
      return;
    }
    if (dueDate < requestedDate) {
      setErrorMessage(
        "O prazo previsto deve ser igual ou posterior à solicitação."
      );
      return;
    }

    setSubmitting(true);
    const result = await api.createDelivery(
      token,
      {
        client_id: Number(clientId),
        squad_id: squadId ? Number(squadId) : null,
        assignee_id: assigneeId ? Number(assigneeId) : null,
        delivery_type: deliveryType,
        raw_subtype: rawSubtype.trim() || null,
        title: title.trim(),
        requested_date: requestedDate,
        due_date: dueDate,
        delivery_url: deliveryUrl.trim() || null,
        notes: notes.trim() || null,
      },
      referenceDate
    );
    setSubmitting(false);

    if (!result.ok) {
      setErrorMessage(result.error);
      return;
    }

    onCreated(result.data);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Nova entrega"
        onClick={(e) => e.stopPropagation()}
        className="modal-panel max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[12px] border border-[#E5E8EC] bg-white p-6 shadow-[0_24px_60px_rgba(14,14,16,0.24)]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E5E8EC] pb-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#23292E]">
              Nova entrega
            </h2>
            <p className="mt-0.5 text-xs text-[#687082]">
              Relatórios entram direto em produção; Conteúdos e Análises iniciam
              aguardando aprovação de planejamento.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[6px] p-1.5 text-[#687082] hover:bg-[#F6F8F9] hover:text-[#23292E]"
            aria-label="Fechar janela"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {errorMessage && (
            <div className="flex items-start gap-2 rounded-[8px] border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#23292E]">
                Cliente *
              </label>
              <select
                required
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="h-9 w-full rounded-[8px] border border-[#E5E8EC] bg-white px-2.5 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
              >
                <option value="">Selecione...</option>
                {(metadata?.clients || []).map((client) => (
                  <option key={client.id} value={String(client.id)}>
                    {client.name}
                  </option>
                ))}
              </select>
              {selectedClient && (
                <p className="mt-1 text-[11px] text-[#687082]">
                  {[
                    selectedClient.contract_due_day
                      ? `SLA dia ${selectedClient.contract_due_day}`
                      : null,
                    selectedClient.requires_legal_review
                      ? "Revisão Jurídico"
                      : null,
                    selectedClient.requires_po_review ? "Revisão PO" : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Fluxo padrão de aprovação"}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#23292E]">
                Tipo de entrega *
              </label>
              <select
                value={deliveryType}
                onChange={(e) =>
                  setDeliveryType(e.target.value as DeliveryType)
                }
                className="h-9 w-full rounded-[8px] border border-[#E5E8EC] bg-white px-2.5 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
              >
                <option value="content">Conteúdo</option>
                <option value="analysis">Análise</option>
                <option value="report">Relatório</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#23292E]">
                Título da entrega *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Auditoria técnica de Core Web Vitals"
                className="h-9 w-full rounded-[8px] border border-[#E5E8EC] px-3 text-xs text-[#23292E] placeholder:text-[#8B93A4] focus:border-[#1649FF] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#23292E]">
                Subtipo (opcional)
              </label>
              <input
                type="text"
                value={rawSubtype}
                onChange={(e) => setRawSubtype(e.target.value)}
                placeholder="Ex.: Artigo, On-page..."
                className="h-9 w-full rounded-[8px] border border-[#E5E8EC] px-3 text-xs text-[#23292E] placeholder:text-[#8B93A4] focus:border-[#1649FF] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#23292E]">
                Responsável
              </label>
              <select
                value={assigneeId}
                onChange={(e) => handleAssigneeChange(e.target.value)}
                className="h-9 w-full rounded-[8px] border border-[#E5E8EC] bg-white px-2.5 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
              >
                <option value="">Definir depois</option>
                {activeAssignees.map((assignee) => (
                  <option key={assignee.id} value={String(assignee.id)}>
                    {assignee.name}
                    {assignee.squad_name ? ` · ${assignee.squad_name}` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#23292E]">
                Squad
              </label>
              <select
                value={squadId}
                onChange={(e) => setSquadId(e.target.value)}
                className="h-9 w-full rounded-[8px] border border-[#E5E8EC] bg-white px-2.5 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
              >
                <option value="">Automática / Sem squad</option>
                {(metadata?.squads || []).map((squad) => (
                  <option key={squad.id} value={String(squad.id)}>
                    {squad.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#23292E]">
                Data de solicitação *
              </label>
              <input
                type="date"
                required
                value={requestedDate}
                onChange={(e) => setRequestedDate(e.target.value)}
                className="h-9 w-full rounded-[8px] border border-[#E5E8EC] px-2.5 text-xs text-[#23292E] tabular-nums focus:border-[#1649FF] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#23292E]">
                Prazo combinado *
              </label>
              <input
                type="date"
                required
                value={dueDate}
                min={requestedDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-9 w-full rounded-[8px] border border-[#E5E8EC] px-2.5 text-xs text-[#23292E] tabular-nums focus:border-[#1649FF] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#23292E]">
              Link da pauta ou documento (opcional)
            </label>
            <input
              type="url"
              value={deliveryUrl}
              onChange={(e) => setDeliveryUrl(e.target.value)}
              placeholder="https://docs.google.com/..."
              className="h-9 w-full rounded-[8px] border border-[#E5E8EC] px-3 text-xs text-[#23292E] placeholder:text-[#8B93A4] focus:border-[#1649FF] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#23292E]">
              Observações internas da Agência (opcional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notas operacionais visíveis apenas para analistas..."
              className="w-full rounded-[8px] border border-[#E5E8EC] px-3 py-2 text-xs text-[#23292E] placeholder:text-[#8B93A4] focus:border-[#1649FF] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#E5E8EC] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-[8px] border border-[#E5E8EC] px-4 py-2 text-xs font-medium text-[#404555] hover:bg-[#F6F8F9]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="pressable rounded-[8px] bg-[#1649FF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#123CE0] disabled:opacity-50"
            >
              {submitting ? "Cadastrando..." : "Cadastrar entrega"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
