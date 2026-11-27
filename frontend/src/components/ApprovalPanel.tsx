"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Link2,
  Send,
  SlidersHorizontal,
  UserPlus,
} from "lucide-react";
import { api } from "@/lib/api";
import { STATUS_LABELS, getTodayIsoDate } from "@/lib/labels";
import type {
  ApprovalDecision,
  DeliveryDetail,
  DeliveryStatus,
  MetadataResponse,
  UserRole,
} from "@/lib/types";

interface ApprovalPanelProps {
  role: UserRole;
  token: string;
  referenceDate: string;
  delivery: DeliveryDetail;
  metadata: MetadataResponse | null;
  onUpdated: (updated: DeliveryDetail) => void;
}

export function ApprovalPanel({
  role,
  token,
  referenceDate,
  delivery,
  metadata,
  onUpdated,
}: ApprovalPanelProps) {
  const isAnalyst = role === "analyst";

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [selectedDecision, setSelectedDecision] =
    useState<ApprovalDecision>("approve");
  const [decisionComment, setDecisionComment] = useState("");

  const [submitUrl, setSubmitUrl] = useState(delivery.delivery_url || "");
  const [submitDate, setSubmitDate] = useState(
    delivery.delivered_date || getTodayIsoDate()
  );
  const [submitComment, setSubmitComment] = useState("");

  const [resubmitDueDate, setResubmitDueDate] = useState(
    delivery.due_date || ""
  );
  const [resubmitComment, setResubmitComment] = useState("");

  const [quickAssigneeId, setQuickAssigneeId] = useState("");

  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState(delivery.title);
  const [editDueDate, setEditDueDate] = useState(delivery.due_date || "");
  const [editAssigneeId, setEditAssigneeId] = useState(
    delivery.assignee_id && delivery.assignee_is_active
      ? String(delivery.assignee_id)
      : ""
  );
  const [editSquadId, setEditSquadId] = useState(
    delivery.squad_id ? String(delivery.squad_id) : ""
  );
  const [editUrl, setEditUrl] = useState(delivery.delivery_url || "");
  const [editStatus, setEditStatus] = useState<DeliveryStatus>(delivery.status);
  const [editNotes, setEditNotes] = useState(delivery.notes || "");
  const [editComment, setEditComment] = useState("");

  useEffect(() => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSelectedDecision("approve");
    setDecisionComment("");
    setSubmitUrl(delivery.delivery_url || "");
    setSubmitDate(delivery.delivered_date || getTodayIsoDate());
    setSubmitComment("");
    setResubmitDueDate(delivery.due_date || "");
    setResubmitComment("");
    setQuickAssigneeId("");
    setEditTitle(delivery.title);
    setEditDueDate(delivery.due_date || "");
    setEditAssigneeId(
      delivery.assignee_id && delivery.assignee_is_active
        ? String(delivery.assignee_id)
        : ""
    );
    setEditSquadId(delivery.squad_id ? String(delivery.squad_id) : "");
    setEditUrl(delivery.delivery_url || "");
    setEditStatus(delivery.status);
    setEditNotes(delivery.notes || "");
    setEditComment("");
  }, [delivery]);

  const activeAssignees = (metadata?.assignees || []).filter(
    (item) => item.is_active
  );

  const canDecidePlanning =
    delivery.planning_approval_status !== "not_applicable" &&
    delivery.status === "pending_planning";

  const canDecideFinal = delivery.status === "pending_approval";

  const canResubmitPlanning =
    isAnalyst &&
    delivery.status === "changes_requested" &&
    delivery.planning_approval_status === "rejected";

  const canSubmitForApproval =
    isAnalyst &&
    (delivery.status === "in_production" ||
      (delivery.status === "changes_requested" &&
        (delivery.planning_approval_status === "approved" ||
          delivery.planning_approval_status === "approved_with_caveats" ||
          delivery.planning_approval_status === "not_applicable")));

  const handleDecisionSubmit = async (
    stage: "planning" | "final",
    event: React.FormEvent
  ) => {
    event.preventDefault();
    const trimmed = decisionComment.trim();
    if (selectedDecision !== "approve" && !trimmed) {
      setErrorMsg(
        "Informe um comentário explicando as ressalvas ou ajustes solicitados."
      );
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const payload = {
      decision: selectedDecision,
      comment: trimmed || null,
    };

    const res =
      stage === "planning"
        ? await api.decidePlanning(token, delivery.id, payload, referenceDate)
        : await api.decideFinal(token, delivery.id, payload, referenceDate);

    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }

    setDecisionComment("");
    setSuccessMsg("Decisão registrada.");
    onUpdated(res.data);
  };

  const handleQuickReassign = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = Number(quickAssigneeId);
    if (!parsed) {
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const res = await api.reassignDelivery(
      token,
      delivery.id,
      { assignee_id: parsed },
      referenceDate
    );
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setSuccessMsg("Responsável atualizado.");
    onUpdated(res.data);
  };

  const handleSubmitDeliverable = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    const res = await api.submitDelivery(
      token,
      delivery.id,
      {
        delivery_url: submitUrl.trim(),
        delivered_date: submitDate || null,
        comment: submitComment.trim() || null,
      },
      referenceDate
    );
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setSuccessMsg("Entregável enviado para aprovação do cliente.");
    onUpdated(res.data);
  };

  const handleResubmitPlanning = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    const res = await api.resubmitPlanning(
      token,
      delivery.id,
      {
        due_date: resubmitDueDate || null,
        comment: resubmitComment.trim() || null,
      },
      referenceDate
    );
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setSuccessMsg("Planejamento reenviado para aprovação.");
    onUpdated(res.data);
  };

  const handleSaveProperties = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    const res = await api.updateDelivery(
      token,
      delivery.id,
      {
        title: editTitle.trim(),
        due_date: editDueDate || null,
        assignee_id: editAssigneeId ? Number(editAssigneeId) : null,
        squad_id: editSquadId ? Number(editSquadId) : null,
        delivery_url: editUrl.trim() || null,
        status: editStatus,
        notes: editNotes.trim() || null,
        comment: editComment.trim() || null,
      },
      referenceDate
    );
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setEditOpen(false);
    setSuccessMsg("Propriedades atualizadas.");
    onUpdated(res.data);
  };

  return (
    <div className="space-y-4">
      {(delivery.delivery_url || delivery.delivery_reference) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#E5E8EC] bg-white px-4 py-3">
          <div className="flex min-w-0 items-center gap-2 text-xs text-[#404555]">
            <Link2 className="h-3.5 w-3.5 shrink-0 text-[#687082]" />
            <span className="truncate">
              {delivery.delivery_url || delivery.delivery_reference}
            </span>
          </div>
          {delivery.delivery_url && (
            <a
              href={delivery.delivery_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 rounded-[6px] bg-[#EEF2FF] px-2.5 py-1 text-xs font-semibold text-[#1649FF] hover:bg-[#dfe7ff]"
            >
              <span>Abrir arquivo</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-[8px] border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2 rounded-[8px] border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800">
          <Check className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
          <span>{successMsg}</span>
        </div>
      )}

      {isAnalyst && delivery.needs_reassignment && (
        <form
          onSubmit={handleQuickReassign}
          className="rounded-[10px] border border-rose-200 bg-rose-50/60 p-4"
        >
          <h3 className="font-display text-xs font-semibold text-[#991B1B]">
            Entrega sem responsável ativo
          </h3>
          <p className="mt-0.5 text-xs text-[#7F1D1D]">
            Escolha um analista ativo para assumir esta demanda imediatamente.
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <select
              required
              value={quickAssigneeId}
              onChange={(e) => setQuickAssigneeId(e.target.value)}
              className="h-8.5 flex-1 rounded-[8px] border border-rose-200 bg-white px-2.5 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
            >
              <option value="">Selecionar analista ativo...</option>
              {activeAssignees.map((a) => (
                <option key={a.id} value={String(a.id)}>
                  {a.name} {a.squad_name ? `· ${a.squad_name}` : ""}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={busy || !quickAssigneeId}
              className="pressable inline-flex h-8.5 items-center gap-1.5 rounded-[8px] bg-[#DC2626] px-3 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Atribuir
            </button>
          </div>
        </form>
      )}

      {(canDecidePlanning || canDecideFinal) && (
        <form
          onSubmit={(e) =>
            void handleDecisionSubmit(
              canDecidePlanning ? "planning" : "final",
              e
            )
          }
          className="rounded-[10px] border border-[#E5E8EC] bg-white p-4"
        >
          <h3 className="font-display text-sm font-semibold text-[#23292E]">
            {canDecidePlanning
              ? "Decisão de planejamento"
              : "Decisão da entrega final"}
          </h3>
          <p className="mt-0.5 text-xs text-[#687082]">
            {canDecidePlanning
              ? "Valide a pauta/escopo para liberar o início da produção."
              : "Revise o arquivo entregue e registre sua aprovação ou pedido de ajuste."}
          </p>

          <div className="mt-3 grid grid-cols-3 gap-1.5">
            {(
              [
                { key: "approve", label: "Aprovar" },
                { key: "approve_with_caveats", label: "Com ressalvas" },
                { key: "request_changes", label: "Pedir ajuste" },
              ] as const
            ).map((opt) => {
              const active = selectedDecision === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setSelectedDecision(opt.key)}
                  className={`pressable rounded-[8px] border px-2.5 py-2 text-xs font-medium ${
                    active
                      ? opt.key === "request_changes"
                        ? "border-amber-500 bg-amber-50 text-amber-900"
                        : "border-[#1649FF] bg-[#EEF2FF] text-[#1649FF]"
                      : "border-[#E5E8EC] bg-white text-[#404555] hover:bg-[#F9FAFB]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="mt-3">
            <textarea
              rows={2}
              value={decisionComment}
              onChange={(e) => setDecisionComment(e.target.value)}
              required={selectedDecision !== "approve"}
              placeholder={
                selectedDecision === "approve"
                  ? "Comentário opcional..."
                  : selectedDecision === "approve_with_caveats"
                    ? "Descreva as ressalvas para a equipe (obrigatório)..."
                    : "Explique o que precisa ser ajustado (obrigatório)..."
              }
              className="w-full rounded-[8px] border border-[#E5E8EC] px-3 py-2 text-xs text-[#23292E] placeholder:text-[#8B93A4] focus:border-[#1649FF] focus:outline-none"
            />
          </div>

          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="pressable rounded-[8px] bg-[#1649FF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#123CE0] disabled:opacity-50"
            >
              {busy ? "Registrando..." : "Confirmar decisão"}
            </button>
          </div>
        </form>
      )}

      {canSubmitForApproval && (
        <form
          onSubmit={handleSubmitDeliverable}
          className="rounded-[10px] border border-[#E5E8EC] bg-white p-4"
        >
          <h3 className="font-display text-sm font-semibold text-[#23292E]">
            Enviar entregável para aprovação
          </h3>
          <p className="mt-0.5 text-xs text-[#687082]">
            Anexe o link final para notificar e liberar a avaliação do cliente.
          </p>

          <div className="mt-3 space-y-2.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#404555]">
                URL do entregável *
              </label>
              <input
                type="url"
                required
                value={submitUrl}
                onChange={(e) => setSubmitUrl(e.target.value)}
                placeholder="https://docs.google.com/..."
                className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] px-3 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#404555]">
                  Data do envio
                </label>
                <input
                  type="date"
                  value={submitDate}
                  onChange={(e) => setSubmitDate(e.target.value)}
                  className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] px-2.5 text-xs text-[#23292E] tabular-nums focus:border-[#1649FF] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#404555]">
                  Nota ao cliente (opcional)
                </label>
                <input
                  type="text"
                  value={submitComment}
                  onChange={(e) => setSubmitComment(e.target.value)}
                  placeholder="Resumo da entrega..."
                  className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] px-2.5 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="pressable inline-flex items-center gap-1.5 rounded-[8px] bg-[#1649FF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#123CE0] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {busy ? "Enviando..." : "Enviar para aprovação"}
            </button>
          </div>
        </form>
      )}

      {canResubmitPlanning && (
        <form
          onSubmit={handleResubmitPlanning}
          className="rounded-[10px] border border-[#E5E8EC] bg-white p-4"
        >
          <h3 className="font-display text-sm font-semibold text-[#23292E]">
            Reenviar planejamento revisado
          </h3>
          <p className="mt-0.5 text-xs text-[#687082]">
            Após ajustar o escopo pedido pelo cliente, devolva para validação.
          </p>

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#404555]">
                Prazo previsto
              </label>
              <input
                type="date"
                value={resubmitDueDate}
                onChange={(e) => setResubmitDueDate(e.target.value)}
                className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] px-2.5 text-xs text-[#23292E] tabular-nums focus:border-[#1649FF] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#404555]">
                O que foi ajustado
              </label>
              <input
                type="text"
                value={resubmitComment}
                onChange={(e) => setResubmitComment(e.target.value)}
                placeholder="Resumo da revisão..."
                className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] px-2.5 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="pressable rounded-[8px] bg-[#1649FF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#123CE0] disabled:opacity-50"
            >
              {busy ? "Reenviando..." : "Reenviar planejamento"}
            </button>
          </div>
        </form>
      )}

      {!isAnalyst && !canDecidePlanning && !canDecideFinal && (
        <div className="rounded-[10px] border border-[#E5E8EC] bg-[#F9FAFB] px-4 py-3 text-xs text-[#687082]">
          Situação atual:{" "}
          <strong className="font-semibold text-[#23292E]">
            {STATUS_LABELS[delivery.status] || delivery.status}
          </strong>
          . Nenhuma ação sua é necessária nesta etapa.
        </div>
      )}

      {isAnalyst && (
        <div className="overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-white">
          <button
            type="button"
            onClick={() => setEditOpen((prev) => !prev)}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-medium text-[#404555] hover:bg-[#F9FAFB]"
          >
            <span className="flex items-center gap-2">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#687082]" />
              <span>Editar propriedades e observações internas</span>
            </span>
            {editOpen ? (
              <ChevronUp className="h-3.5 w-3.5 text-[#687082]" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-[#687082]" />
            )}
          </button>

          {editOpen && (
            <form
              onSubmit={handleSaveProperties}
              className="space-y-3 border-t border-[#E5E8EC] p-4"
            >
              <div>
                <label className="mb-1 block text-xs font-medium text-[#404555]">
                  Título da entrega
                </label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] px-3 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#404555]">
                    Responsável ativo
                  </label>
                  <select
                    value={editAssigneeId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditAssigneeId(val);
                      const chosen = activeAssignees.find(
                        (a) => String(a.id) === val
                      );
                      if (chosen?.squad_id) {
                        setEditSquadId(String(chosen.squad_id));
                      }
                    }}
                    className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] bg-white px-2.5 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
                  >
                    <option value="">Sem responsável</option>
                    {activeAssignees.map((a) => (
                      <option key={a.id} value={String(a.id)}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#404555]">
                    Squad
                  </label>
                  <select
                    value={editSquadId}
                    onChange={(e) => setEditSquadId(e.target.value)}
                    className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] bg-white px-2.5 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
                  >
                    <option value="">Sem squad</option>
                    {(metadata?.squads || []).map((sq) => (
                      <option key={sq.id} value={String(sq.id)}>
                        {sq.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#404555]">
                    Prazo previsto
                  </label>
                  <input
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] px-2.5 text-xs text-[#23292E] tabular-nums focus:border-[#1649FF] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#404555]">
                    Etapa administrativa
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as DeliveryStatus)
                    }
                    className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] bg-white px-2.5 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
                  >
                    {(metadata?.statuses || []).map((st) => (
                      <option key={st.key} value={st.key}>
                        {st.label_pt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#404555]">
                  Link do documento
                </label>
                <input
                  type="url"
                  value={editUrl}
                  onChange={(e) => setEditUrl(e.target.value)}
                  placeholder="https://..."
                  className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] px-3 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#404555]">
                  Observações internas (visíveis apenas para a Agência)
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-[8px] border border-[#E5E8EC] px-3 py-2 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#404555]">
                  Nota no histórico (opcional)
                </label>
                <input
                  type="text"
                  value={editComment}
                  onChange={(e) => setEditComment(e.target.value)}
                  placeholder="Motivo da alteração..."
                  className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] px-3 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="rounded-[8px] border border-[#E5E8EC] px-3 py-1.5 text-xs font-medium text-[#404555] hover:bg-[#F6F8F9]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="pressable rounded-[8px] bg-[#0E0E10] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {busy ? "Salvando..." : "Salvar alterações"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
