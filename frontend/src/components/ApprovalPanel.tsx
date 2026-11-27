"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Ban,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileCheck2,
  Link2,
  RotateCcw,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  UserPlus,
} from "lucide-react";
import { api } from "@/lib/api";
import { STATUS_LABELS, getTodayIsoDate } from "@/lib/labels";
import type {
  ApprovalDecision,
  DeliveryDetail,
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
  const [analystProxyOpen, setAnalystProxyOpen] = useState(false);

  const [noFileNeeded, setNoFileNeeded] = useState(
    Boolean(!delivery.delivery_url && delivery.delivery_reference)
  );
  const [submitUrl, setSubmitUrl] = useState(delivery.delivery_url || "");
  const [submitReference, setSubmitReference] = useState(
    delivery.delivery_reference || ""
  );
  const [submitDate, setSubmitDate] = useState(
    delivery.delivered_date || getTodayIsoDate()
  );
  const [submitComment, setSubmitComment] = useState("");

  const [updateLinkOpen, setUpdateLinkOpen] = useState(false);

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
  const [editNotes, setEditNotes] = useState(delivery.notes || "");
  const [editComment, setEditComment] = useState("");

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");

  useEffect(() => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSelectedDecision("approve");
    setDecisionComment("");
    setAnalystProxyOpen(false);
    setNoFileNeeded(
      Boolean(!delivery.delivery_url && delivery.delivery_reference)
    );
    setSubmitUrl(delivery.delivery_url || "");
    setSubmitReference(delivery.delivery_reference || "");
    setSubmitDate(delivery.delivered_date || getTodayIsoDate());
    setSubmitComment("");
    setUpdateLinkOpen(false);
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
    setEditNotes(delivery.notes || "");
    setEditComment("");
    setCancelOpen(false);
    setCancelReason("");
    setReopenOpen(false);
    setReopenReason("");
  }, [delivery]);

  const activeAssignees = (metadata?.assignees || []).filter(
    (item) => item.is_active
  );

  const isTerminal =
    delivery.status === "approved" || delivery.status === "cancelled";

  const awaitingPlanningDecision =
    delivery.planning_approval_status !== "not_applicable" &&
    delivery.status === "pending_planning";

  const awaitingFinalDecision = delivery.status === "pending_approval";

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

    if (isAnalyst && !trimmed) {
      setErrorMsg(
        "Informe a justificativa do registro em nome do cliente (ex.: validado em reunião ou e-mail)."
      );
      return;
    }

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
    setAnalystProxyOpen(false);
    setSuccessMsg("Decisão registrada e etapa atualizada.");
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
    const cleanedUrl = submitUrl.trim();
    const cleanedRef = submitReference.trim();

    if (!noFileNeeded && !cleanedUrl) {
      setErrorMsg("Informe o link do entregável ou marque que não há arquivo externo.");
      return;
    }
    if (noFileNeeded && cleanedRef.length < 3) {
      setErrorMsg(
        "Descreva onde ou como a entrega sem arquivo foi realizada (ex.: aplicado direto no CMS)."
      );
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    const res = await api.submitDelivery(
      token,
      delivery.id,
      {
        delivery_url: noFileNeeded ? null : cleanedUrl,
        delivery_reference: noFileNeeded ? cleanedRef : null,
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

  const handleUpdateSubmittedReference = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanedUrl = submitUrl.trim();
    const cleanedRef = submitReference.trim();
    if (!noFileNeeded && !cleanedUrl) {
      setErrorMsg("Informe a URL atualizada do entregável.");
      return;
    }
    if (noFileNeeded && cleanedRef.length < 3) {
      setErrorMsg("Descreva a referência atualizada da entrega sem arquivo.");
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    const res = await api.updateDelivery(
      token,
      delivery.id,
      {
        delivery_url: noFileNeeded ? null : cleanedUrl,
        delivery_reference: noFileNeeded ? cleanedRef : null,
        comment: "Referência do entregável atualizada.",
      },
      referenceDate
    );
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setUpdateLinkOpen(false);
    setSuccessMsg("Referência do entregável atualizada.");
    onUpdated(res.data);
  };

  const handleResubmitPlanning = async (event: React.FormEvent) => {
    event.preventDefault();
    if (resubmitComment.trim().length < 3) {
      setErrorMsg("Descreva o que foi ajustado no planejamento antes de reenviar.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const res = await api.resubmitPlanning(
      token,
      delivery.id,
      {
        due_date: resubmitDueDate || null,
        comment: resubmitComment.trim(),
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
    setSuccessMsg("Cadastro da entrega atualizado.");
    onUpdated(res.data);
  };

  const handleCancelDelivery = async (event: React.FormEvent) => {
    event.preventDefault();
    if (cancelReason.trim().length < 3) {
      setErrorMsg("Informe o motivo do cancelamento.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const res = await api.cancelDelivery(
      token,
      delivery.id,
      { comment: cancelReason.trim() },
      referenceDate
    );
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setCancelOpen(false);
    setSuccessMsg("Entrega cancelada.");
    onUpdated(res.data);
  };

  const handleReopenDelivery = async (event: React.FormEvent) => {
    event.preventDefault();
    if (reopenReason.trim().length < 3) {
      setErrorMsg("Informe a justificativa para reabrir a entrega.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    const res = await api.reopenDelivery(
      token,
      delivery.id,
      { comment: reopenReason.trim() },
      referenceDate
    );
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setReopenOpen(false);
    setSuccessMsg("Entrega reaberta.");
    onUpdated(res.data);
  };

  const renderDecisionForm = (stage: "planning" | "final", isProxy: boolean) => (
    <form
      onSubmit={(e) => void handleDecisionSubmit(stage, e)}
      className={
        isProxy
          ? "space-y-3 border-t border-[#E5E8EC] p-4"
          : "rounded-[10px] border border-[#E5E8EC] bg-white p-4"
      }
    >
      {!isProxy && (
        <div>
          <h3 className="font-display text-sm font-semibold text-[#23292E]">
            {stage === "planning"
              ? "Decisão de planejamento"
              : "Decisão da entrega final"}
          </h3>
          <p className="mt-0.5 text-xs text-[#687082]">
            {stage === "planning"
              ? "Valide a pauta/escopo para liberar o início da produção."
              : "Revise o entregável e registre sua aprovação ou pedido de ajuste."}
          </p>
        </div>
      )}

      {isProxy && (
        <p className="text-xs text-[#687082]">
          Exceção operacional: registre o retorno formalizado pelo cliente fora
          da plataforma (reunião, ata ou e-mail). A justificativa fica gravada no
          histórico.
        </p>
      )}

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
          required={isProxy || selectedDecision !== "approve"}
          placeholder={
            isProxy
              ? "Justificativa obrigatória (ex.: aprovado pelo cliente em reunião semanal de hoje)..."
              : selectedDecision === "approve"
                ? "Comentário opcional..."
                : selectedDecision === "approve_with_caveats"
                  ? "Descreva as ressalvas para a equipe (obrigatório)..."
                  : "Explique o que precisa ser ajustado (obrigatório)..."
          }
          className="w-full rounded-[8px] border border-[#E5E8EC] px-3 py-2 text-xs text-[#23292E] placeholder:text-[#8B93A4] focus:border-[#1649FF] focus:outline-none"
        />
      </div>

      <div className="mt-3 flex justify-end gap-2">
        {isProxy && (
          <button
            type="button"
            onClick={() => setAnalystProxyOpen(false)}
            className="rounded-[8px] border border-[#E5E8EC] px-3 py-1.5 text-xs font-medium text-[#404555] hover:bg-[#F6F8F9]"
          >
            Cancelar
          </button>
        )}
        <button
          type="submit"
          disabled={busy}
          className="pressable rounded-[8px] bg-[#1649FF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#123CE0] disabled:opacity-50"
        >
          {busy ? "Registrando..." : "Confirmar decisão"}
        </button>
      </div>
    </form>
  );

  return (
    <div className="space-y-3.5">
      {(delivery.delivery_url || delivery.delivery_reference) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#E5E8EC] bg-white px-4 py-3">
          <div className="flex min-w-0 items-center gap-2 text-xs text-[#404555]">
            {delivery.delivery_url ? (
              <Link2 className="h-3.5 w-3.5 shrink-0 text-[#687082]" />
            ) : (
              <FileCheck2 className="h-3.5 w-3.5 shrink-0 text-[#1649FF]" />
            )}
            <span className="truncate">
              {delivery.delivery_url ||
                `Entrega sem arquivo externo: ${delivery.delivery_reference}`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {isAnalyst && awaitingFinalDecision && (
              <button
                type="button"
                onClick={() => setUpdateLinkOpen((prev) => !prev)}
                className="text-xs font-medium text-[#687082] hover:text-[#23292E]"
              >
                {updateLinkOpen ? "Fechar edição" : "Corrigir"}
              </button>
            )}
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
        </div>
      )}

      {isAnalyst && awaitingFinalDecision && updateLinkOpen && (
        <form
          onSubmit={handleUpdateSubmittedReference}
          className="rounded-[10px] border border-[#E5E8EC] bg-white p-4 space-y-2.5"
        >
          <p className="text-xs font-semibold text-[#23292E]">
            Corrigir link ou referência enviada
          </p>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#404555] select-none">
            <input
              type="checkbox"
              checked={noFileNeeded}
              onChange={(e) => setNoFileNeeded(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 accent-[#1649FF]"
            />
            <span>Entrega sem arquivo externo</span>
          </label>
          {noFileNeeded ? (
            <input
              type="text"
              required
              value={submitReference}
              onChange={(e) => setSubmitReference(e.target.value)}
              placeholder="Ex.: implementado direto no CMS do cliente..."
              className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] px-3 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
            />
          ) : (
            <input
              type="url"
              required
              value={submitUrl}
              onChange={(e) => setSubmitUrl(e.target.value)}
              placeholder="https://docs.google.com/..."
              className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] px-3 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
            />
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setUpdateLinkOpen(false)}
              className="rounded-[8px] border border-[#E5E8EC] px-3 py-1.5 text-xs font-medium text-[#404555]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="pressable rounded-[8px] bg-[#0E0E10] px-3 py-1.5 text-xs font-semibold text-white"
            >
              Salvar referência
            </button>
          </div>
        </form>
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

      {!isAnalyst &&
        (awaitingPlanningDecision || awaitingFinalDecision) &&
        renderDecisionForm(
          awaitingPlanningDecision ? "planning" : "final",
          false
        )}

      {isAnalyst && (awaitingPlanningDecision || awaitingFinalDecision) && (
        <div className="overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F9FAFB] px-4 py-3 text-xs">
            <span className="text-[#404555]">
              Aguardando retorno do cliente em{" "}
              <strong className="font-semibold text-[#23292E]">
                {awaitingPlanningDecision
                  ? "Planejamento"
                  : "Aprovação final"}
              </strong>
              .
            </span>
            <button
              type="button"
              onClick={() => setAnalystProxyOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 font-medium text-[#1649FF] hover:underline"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>Registrar decisão pelo cliente</span>
            </button>
          </div>

          {analystProxyOpen &&
            renderDecisionForm(
              awaitingPlanningDecision ? "planning" : "final",
              true
            )}
        </div>
      )}

      {canSubmitForApproval && (
        <form
          onSubmit={handleSubmitDeliverable}
          className="rounded-[10px] border border-[#E5E8EC] bg-white p-4"
        >
          <h3 className="font-display text-sm font-semibold text-[#23292E]">
            Concluir produção e enviar para aprovação
          </h3>
          <p className="mt-0.5 text-xs text-[#687082]">
            Informe o link do arquivo ou registre a exceção caso a entrega não
            utilize documento externo.
          </p>

          <div className="mt-3 space-y-2.5">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#404555] select-none">
              <input
                type="checkbox"
                checked={noFileNeeded}
                onChange={(e) => setNoFileNeeded(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 accent-[#1649FF]"
              />
              <span>
                Entrega sem arquivo externo (aplicada no site/CMS ou apresentada
                em reunião)
              </span>
            </label>

            {noFileNeeded ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-[#404555]">
                  Onde ou como a entrega foi realizada *
                </label>
                <input
                  type="text"
                  required
                  value={submitReference}
                  onChange={(e) => setSubmitReference(e.target.value)}
                  placeholder="Ex.: Otimização publicada direto no WordPress do cliente"
                  className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] px-3 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
                />
              </div>
            ) : (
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
            )}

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
                  placeholder="Resumo do que foi realizado..."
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
                Resumo do ajuste realizado *
              </label>
              <input
                type="text"
                required
                value={resubmitComment}
                onChange={(e) => setResubmitComment(e.target.value)}
                placeholder="Ex.: Incluídas keywords sugeridas..."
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

      {!isAnalyst && !awaitingPlanningDecision && !awaitingFinalDecision && (
        <div className="rounded-[10px] border border-[#E5E8EC] bg-[#F9FAFB] px-4 py-3 text-xs text-[#687082]">
          Situação atual:{" "}
          <strong className="font-semibold text-[#23292E]">
            {STATUS_LABELS[delivery.status] || delivery.status}
          </strong>
          . Nenhuma ação sua é necessária nesta etapa.
        </div>
      )}

      {isAnalyst && isTerminal && (
        <div className="overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F9FAFB] px-4 py-3 text-xs">
            <span className="text-[#404555]">
              Entrega encerrada como{" "}
              <strong className="font-semibold text-[#23292E]">
                {STATUS_LABELS[delivery.status]}
              </strong>
              .
            </span>
            <button
              type="button"
              onClick={() => setReopenOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 font-medium text-[#23292E] hover:text-[#1649FF]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reabrir entrega</span>
            </button>
          </div>

          {reopenOpen && (
            <form
              onSubmit={handleReopenDelivery}
              className="space-y-2.5 border-t border-[#E5E8EC] p-4"
            >
              <p className="text-xs text-[#687082]">
                A entrega retornará automaticamente para a etapa ativa pendente
                mediante justificativa no histórico.
              </p>
              <input
                type="text"
                required
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="Motivo obrigatório para reabertura..."
                className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] px-3 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReopenOpen(false)}
                  className="rounded-[8px] border border-[#E5E8EC] px-3 py-1.5 text-xs font-medium text-[#404555]"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="pressable rounded-[8px] bg-[#0E0E10] px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {busy ? "Reabrindo..." : "Confirmar reabertura"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {isAnalyst && (
        <div className="overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-white">
          <div className="flex items-center justify-between px-4 py-2.5">
            <button
              type="button"
              onClick={() => {
                setEditOpen((prev) => !prev);
                setCancelOpen(false);
              }}
              className="flex flex-1 items-center gap-2 text-left text-xs font-medium text-[#404555] hover:text-[#23292E]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#687082]" />
              <span>Editar cadastro e observações internas</span>
              {editOpen ? (
                <ChevronUp className="h-3.5 w-3.5 text-[#687082]" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-[#687082]" />
              )}
            </button>

            {!isTerminal && (
              <button
                type="button"
                onClick={() => {
                  setCancelOpen((prev) => !prev);
                  setEditOpen(false);
                }}
                className="inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-xs font-medium text-[#687082] hover:bg-rose-50 hover:text-[#DC2626]"
              >
                <Ban className="h-3 w-3" />
                <span>Cancelar entrega</span>
              </button>
            )}
          </div>

          {cancelOpen && !isTerminal && (
            <form
              onSubmit={handleCancelDelivery}
              className="space-y-2.5 border-t border-[#E5E8EC] bg-rose-50/30 p-4"
            >
              <p className="text-xs font-semibold text-rose-950">
                Cancelar esta entrega
              </p>
              <p className="text-xs text-rose-900/80">
                Informe o motivo do cancelamento para registro permanente no
                histórico.
              </p>
              <input
                type="text"
                required
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Ex.: Demanda substituída a pedido do cliente..."
                className="h-8.5 w-full rounded-[8px] border border-rose-200 bg-white px-3 text-xs text-[#23292E] focus:border-[#DC2626] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelOpen(false)}
                  className="rounded-[8px] border border-[#E5E8EC] bg-white px-3 py-1.5 text-xs font-medium text-[#404555]"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="pressable rounded-[8px] bg-[#DC2626] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {busy ? "Cancelando..." : "Confirmar cancelamento"}
                </button>
              </div>
            </form>
          )}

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

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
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
                  placeholder="Motivo da atualização de prazo ou responsável..."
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
                  {busy ? "Salvando..." : "Salvar cadastro"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
