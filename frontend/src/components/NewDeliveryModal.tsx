"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Clock, Info, Plus, X } from "lucide-react";
import { api } from "@/lib/api";
import { getTodayIsoDate } from "@/lib/labels";
import type {
  DeliveryDetail,
  DeliveryType,
  MetadataResponse,
} from "@/lib/types";

interface NewDeliveryModalProps {
  open: boolean;
  token: string;
  referenceDate: string;
  metadata: MetadataResponse | null;
  onClose: () => void;
  onCreated: (delivery: DeliveryDetail) => void;
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function NewDeliveryModal({
  open,
  token,
  referenceDate,
  metadata,
  onClose,
  onCreated,
}: NewDeliveryModalProps) {
  const today = getTodayIsoDate();
  const [clientId, setClientId] = useState<string>("");
  const [deliveryType, setDeliveryType] = useState<DeliveryType>("content");
  const [rawSubtype, setRawSubtype] = useState<string>("");
  const [title, setTitle] = useState<string>("");
  const [assigneeId, setAssigneeId] = useState<string>("");
  const [squadId, setSquadId] = useState<string>("");
  const [requestedDate, setRequestedDate] = useState<string>(today);
  const [dueDate, setDueDate] = useState<string>("");
  const [deliveryUrl, setDeliveryUrl] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setErrorMessage(null);
      const baseDate = getTodayIsoDate();
      setRequestedDate(baseDate);
      if (!dueDate) {
        const nextWeek = new Date();
        nextWeek.setDate(nextWeek.getDate() + 7);
        const y = nextWeek.getFullYear();
        const m = String(nextWeek.getMonth() + 1).padStart(2, "0");
        const d = String(nextWeek.getDate()).padStart(2, "0");
        setDueDate(`${y}-${m}-${d}`);
      }
    }
  }, [open, dueDate]);

  if (!open) {
    return null;
  }

  const activeAssignees = (metadata?.assignees ?? []).filter(
    (item) => item.is_active
  );
  const selectedClient = metadata?.clients.find(
    (c) => String(c.id) === clientId
  );

  const handleAssigneeChange = (nextAssigneeId: string) => {
    setAssigneeId(nextAssigneeId);
    if (nextAssigneeId) {
      const found = activeAssignees.find(
        (item) => String(item.id) === nextAssigneeId
      );
      if (found?.squad_id) {
        setSquadId(String(found.squad_id));
      }
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    const parsedClientId = Number(clientId);
    if (!clientId || Number.isNaN(parsedClientId) || parsedClientId <= 0) {
      setErrorMessage("Selecione o cliente destinatário da entrega.");
      return;
    }

    const cleanedTitle = title.trim();
    if (cleanedTitle.length < 2) {
      setErrorMessage(
        "Informe um título descritivo com pelo menos 2 caracteres."
      );
      return;
    }

    if (!requestedDate || !dueDate) {
      setErrorMessage(
        "Preencha a data de solicitação e o prazo previsto (formato AAAA-MM-DD)."
      );
      return;
    }

    if (dueDate < requestedDate) {
      setErrorMessage(
        "O prazo previsto não pode ser anterior à data de solicitação."
      );
      return;
    }

    const cleanedUrl = deliveryUrl.trim();
    if (cleanedUrl && !isValidHttpUrl(cleanedUrl)) {
      setErrorMessage(
        "O link do entregável deve ser uma URL completa iniciada por https:// ou http://."
      );
      return;
    }

    setSubmitting(true);
    const result = await api.createDelivery(
      token,
      {
        client_id: parsedClientId,
        delivery_type: deliveryType,
        raw_subtype: rawSubtype.trim() || null,
        title: cleanedTitle,
        assignee_id: assigneeId ? Number(assigneeId) : null,
        squad_id: squadId ? Number(squadId) : null,
        requested_date: requestedDate,
        due_date: dueDate,
        delivery_url: cleanedUrl || null,
        notes: notes.trim() || null,
      },
      referenceDate
    );
    setSubmitting(false);

    if (!result.ok) {
      setErrorMessage(result.error);
      return;
    }

    setTitle("");
    setRawSubtype("");
    setDeliveryUrl("");
    setNotes("");
    onCreated(result.data);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Cadastrar Nova Entrega
            </h2>
            <p className="text-xs text-slate-500">
              O fluxo inicial de aprovação se adapta automaticamente ao tipo selecionado.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {errorMessage}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Cliente *
              </label>
              <select
                required
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Selecione um cliente...</option>
                {metadata?.clients.map((client) => (
                  <option key={client.id} value={String(client.id)}>
                    {client.name}
                  </option>
                ))}
              </select>
              {selectedClient &&
                (selectedClient.contract_due_day !== null ||
                  selectedClient.requires_legal_review ||
                  selectedClient.requires_po_review) && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {selectedClient.contract_due_day !== null && (
                      <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                        Contrato: relatório até dia{" "}
                        {selectedClient.contract_due_day}
                      </span>
                    )}
                    {selectedClient.requires_legal_review && (
                      <span className="rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        Exige revisão Jurídico
                      </span>
                    )}
                    {selectedClient.requires_po_review && (
                      <span className="rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        Exige validação PO
                      </span>
                    )}
                  </div>
                )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Tipo de Entrega *
              </label>
              <select
                value={deliveryType}
                onChange={(e) =>
                  setDeliveryType(e.target.value as DeliveryType)
                }
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                <option value="content">Conteúdo</option>
                <option value="analysis">Análise</option>
                <option value="report">Relatório</option>
              </select>
            </div>
          </div>

          <div
            className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
              deliveryType === "report"
                ? "border-sky-200 bg-sky-50/70 text-sky-900"
                : "border-indigo-200 bg-indigo-50/70 text-indigo-900"
            }`}
          >
            {deliveryType === "report" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            ) : (
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
            )}
            <div>
              <p className="font-semibold">
                {deliveryType === "report"
                  ? "Planejamento não se aplica — a entrega irá direto para Em Produção."
                  : "Nascerá em Aguardando Aprovação de Planejamento pelo cliente."}
              </p>
              <p className="mt-0.5 text-[11px] opacity-85">
                {deliveryType === "report"
                  ? "Relatórios recorrentes dispensam aprovação prévia de pauta e seguem imediatamente para execução."
                  : "O cliente poderá aprovar (com ou sem ressalvas) ou solicitar ajustes antes do envio final."}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Título da Entrega *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Auditoria Técnica de Core Web Vitals Q4"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Subtipo (opcional)
              </label>
              <input
                type="text"
                value={rawSubtype}
                onChange={(e) => setRawSubtype(e.target.value)}
                placeholder="Ex.: Artigo, Auditoria..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Responsável (apenas ativos)
              </label>
              <select
                value={assigneeId}
                onChange={(e) => handleAssigneeChange(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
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
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Squad
              </label>
              <select
                value={squadId}
                onChange={(e) => setSquadId(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Automática / Sem squad</option>
                {metadata?.squads.map((squad) => (
                  <option key={squad.id} value={String(squad.id)}>
                    {squad.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Data de Solicitação *
              </label>
              <input
                type="date"
                required
                value={requestedDate}
                onChange={(e) => setRequestedDate(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Prazo Previsto (SLA) *
              </label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Link do Documento / Pauta (opcional, URL válida)
            </label>
            <input
              type="url"
              value={deliveryUrl}
              onChange={(e) => setDeliveryUrl(e.target.value)}
              placeholder="https://docs.google.com/document/d/..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Observações Operacionais
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contexto do escopo, pontos focais ou requisitos específicos do cliente..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-4">
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <Info className="h-3.5 w-3.5 text-slate-400" />O evento inicial será gravado na linha do tempo.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                {submitting ? "Cadastrando..." : "Criar Entrega"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
