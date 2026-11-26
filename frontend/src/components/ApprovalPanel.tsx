"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  ExternalLink,
  MessageSquareWarning,
  RefreshCw,
  Send,
  Settings2,
  UserCheck,
} from "lucide-react";
import { api } from "@/lib/api";
import { getTodayIsoDate, STATUS_LABELS } from "@/lib/labels";
import type {
  ApprovalDecision,
  DeliveryDetail,
  DeliveryStatus,
  MetadataResponse,
  UserRole,
} from "@/lib/types";

interface ApprovalPanelProps {
  delivery: DeliveryDetail;
  role: UserRole;
  token: string;
  referenceDate: string;
  metadata: MetadataResponse | null;
  onUpdated: (updated: DeliveryDetail) => void;
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function ApprovalPanel({
  delivery,
  role,
  token,
  referenceDate,
  metadata,
  onUpdated,
}: ApprovalPanelProps) {
  const [decisionMode, setDecisionMode] = useState<ApprovalDecision | null>(
    null
  );
  const [decisionComment, setDecisionComment] = useState("");
  const [decisionLoading, setDecisionLoading] = useState(false);

  const [reassignAssigneeId, setReassignAssigneeId] = useState<string>("");
  const [reassignComment, setReassignComment] = useState<string>("");
  const [reassignLoading, setReassignLoading] = useState<boolean>(false);

  const [submitUrl, setSubmitUrl] = useState<string>(
    delivery.delivery_url || ""
  );
  const [submitDate, setSubmitDate] = useState<string>(
    delivery.delivered_date || getTodayIsoDate()
  );
  const [submitComment, setSubmitComment] = useState<string>("");
  const [submitLoading, setSubmitLoading] = useState<boolean>(false);

  const [resubmitDueDate, setResubmitDueDate] = useState<string>(
    delivery.due_date || ""
  );
  const [resubmitComment, setResubmitComment] = useState<string>("");
  const [resubmitLoading, setResubmitLoading] = useState<boolean>(false);

  const [editDueDate, setEditDueDate] = useState<string>(
    delivery.due_date || ""
  );
  const [editStatus, setEditStatus] = useState<DeliveryStatus>(delivery.status);
  const [editNotes, setEditNotes] = useState<string>(delivery.notes || "");
  const [editComment, setEditComment] = useState<string>("");
  const [editLoading, setEditLoading] = useState<boolean>(false);

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  useEffect(() => {
    setSubmitUrl(delivery.delivery_url || "");
    setSubmitDate(delivery.delivered_date || getTodayIsoDate());
    setResubmitDueDate(delivery.due_date || "");
    setEditDueDate(delivery.due_date || "");
    setEditStatus(delivery.status);
    setEditNotes(delivery.notes || "");
    setDecisionMode(null);
    setDecisionComment("");
  }, [
    delivery.id,
    delivery.status,
    delivery.delivery_url,
    delivery.delivered_date,
    delivery.due_date,
    delivery.notes,
  ]);

  const activeAssignees = (metadata?.assignees ?? []).filter(
    (item) => item.is_active
  );

  const canDecidePlanning =
    delivery.planning_approval_status !== "not_applicable" &&
    delivery.status === "pending_planning";

  const canDecideFinal = delivery.status === "pending_approval";

  const planningAlreadyApprovedOrNa =
    delivery.planning_approval_status === "approved" ||
    delivery.planning_approval_status === "approved_with_caveats" ||
    delivery.planning_approval_status === "not_applicable";

  const canAnalystResubmitPlanning =
    role === "analyst" &&
    delivery.status === "changes_requested" &&
    delivery.planning_approval_status === "rejected";

  const canAnalystSubmitFinal =
    role === "analyst" &&
    delivery.status !== "approved" &&
    delivery.status !== "cancelled" &&
    planningAlreadyApprovedOrNa &&
    (delivery.status === "in_production" ||
      delivery.status === "changes_requested");

  const clearFeedback = () => {
    setFeedbackError(null);
    setFeedbackSuccess(null);
  };

  const handlePlanningOrFinalDecision = async (
    stage: "planning" | "final",
    chosenDecision: ApprovalDecision
  ) => {
    clearFeedback();
    const cleanedComment = decisionComment.trim();
    if (
      (chosenDecision === "approve_with_caveats" ||
        chosenDecision === "request_changes") &&
      !cleanedComment
    ) {
      setFeedbackError(
        chosenDecision === "request_changes"
          ? "Descreva o ajuste necessário para orientar a equipe e registrar na linha do tempo."
          : "Informe as ressalvas da aprovação para registro no histórico."
      );
      return;
    }

    setDecisionLoading(true);
    const call =
      stage === "planning" ? api.decidePlanning : api.decideFinal;
    const result = await call(
      token,
      delivery.id,
      {
        decision: chosenDecision,
        comment: cleanedComment || null,
      },
      referenceDate
    );
    setDecisionLoading(false);

    if (!result.ok) {
      setFeedbackError(result.error);
      return;
    }

    setDecisionMode(null);
    setDecisionComment("");
    setFeedbackSuccess(
      chosenDecision === "request_changes"
        ? "Solicitação de ajuste registrada e contador de revisões atualizado."
        : "Aprovação registrada com sucesso na linha do tempo."
    );
    onUpdated(result.data);
  };

  const handleReassign = async (event: React.FormEvent) => {
    event.preventDefault();
    clearFeedback();
    const parsedId = Number(reassignAssigneeId);
    if (!reassignAssigneeId || Number.isNaN(parsedId) || parsedId <= 0) {
      setFeedbackError("Selecione um analista ativo para assumir a entrega.");
      return;
    }

    setReassignLoading(true);
    const result = await api.reassignDelivery(
      token,
      delivery.id,
      {
        assignee_id: parsedId,
        comment: reassignComment.trim() || null,
      },
      referenceDate
    );
    setReassignLoading(false);

    if (!result.ok) {
      setFeedbackError(result.error);
      return;
    }

    setReassignComment("");
    setFeedbackSuccess("Responsável redistribuído com sucesso.");
    onUpdated(result.data);
  };

  const handleSubmitForApproval = async (event: React.FormEvent) => {
    event.preventDefault();
    clearFeedback();
    const cleanedUrl = submitUrl.trim();
    if (!cleanedUrl || !isValidHttpUrl(cleanedUrl)) {
      setFeedbackError(
        "Informe uma URL válida iniciada por https:// ou http:// para o entregável."
      );
      return;
    }

    setSubmitLoading(true);
    const result = await api.submitDelivery(
      token,
      delivery.id,
      {
        delivery_url: cleanedUrl,
        delivered_date: submitDate || null,
        comment: submitComment.trim() || null,
      },
      referenceDate
    );
    setSubmitLoading(false);

    if (!result.ok) {
      setFeedbackError(result.error);
      return;
    }

    setSubmitComment("");
    setFeedbackSuccess("Entrega enviada para aprovação final do cliente.");
    onUpdated(result.data);
  };

  const handleResubmitPlanning = async (event: React.FormEvent) => {
    event.preventDefault();
    clearFeedback();
    setResubmitLoading(true);
    const result = await api.resubmitPlanning(
      token,
      delivery.id,
      {
        due_date: resubmitDueDate || null,
        comment: resubmitComment.trim() || null,
      },
      referenceDate
    );
    setResubmitLoading(false);

    if (!result.ok) {
      setFeedbackError(result.error);
      return;
    }

    setResubmitComment("");
    setFeedbackSuccess(
      "Planejamento revisado e reenviado para aprovação do cliente."
    );
    onUpdated(result.data);
  };

  const handleOperationalUpdate = async (event: React.FormEvent) => {
    event.preventDefault();
    clearFeedback();

    if (editDueDate && editDueDate < delivery.requested_date) {
      setFeedbackError(
        "O prazo previsto não pode ser anterior à data de solicitação."
      );
      return;
    }

    setEditLoading(true);
    const result = await api.updateDelivery(
      token,
      delivery.id,
      {
        due_date: editDueDate || null,
        status: editStatus,
        notes: editNotes.trim() || null,
        comment: editComment.trim() || null,
      },
      referenceDate
    );
    setEditLoading(false);

    if (!result.ok) {
      setFeedbackError(result.error);
      return;
    }

    setEditComment("");
    setFeedbackSuccess("Dados operacionais da entrega atualizados.");
    onUpdated(result.data);
  };

  return (
    <div className="space-y-4">
      {feedbackError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {feedbackError}
        </div>
      )}

      {feedbackSuccess && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {feedbackSuccess}
        </div>
      )}

      {delivery.delivery_url && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-4">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900">
              Arquivo / Documento da Entrega
            </p>
            <p className="mt-0.5 truncate text-xs text-slate-600">
              {delivery.delivery_url}
            </p>
          </div>
          <a
            href={delivery.delivery_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700"
          >
            Abrir arquivo da entrega
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}

      {!delivery.delivery_url && delivery.delivery_reference && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
          <span className="font-semibold text-slate-900">
            Referência informada na origem:{" "}
          </span>
          {delivery.delivery_reference}
        </div>
      )}

      {(canDecidePlanning || canDecideFinal) && (
        <div className="rounded-xl border border-violet-200 bg-white p-5 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="inline-flex items-center rounded-md bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 ring-1 ring-inset ring-violet-600/20">
                {canDecidePlanning
                  ? "Etapa 1 · Decisão de Planejamento"
                  : "Etapa 3 · Aprovação Final da Entrega"}
              </span>
              <h3 className="mt-2 text-sm font-bold text-slate-900">
                {canDecidePlanning
                  ? "Avalie a pauta/planejamento proposto para liberar a produção"
                  : "Revise o entregável consolidado e registre o parecer final"}
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                {role === "analyst"
                  ? "Modo demonstração/operação: registre a decisão do cliente ou simule o fluxo de aprovação."
                  : "Sua decisão atualiza imediatamente o status junto à squad e fica gravada na linha do tempo."}
              </p>
            </div>
          </div>

          {decisionMode === null ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={decisionLoading}
                onClick={() =>
                  void handlePlanningOrFinalDecision(
                    canDecidePlanning ? "planning" : "final",
                    "approve"
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-700 disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
                {canDecidePlanning
                  ? "Aprovar Planejamento"
                  : "Aprovar Entrega Final"}
              </button>

              <button
                type="button"
                disabled={decisionLoading}
                onClick={() => setDecisionMode("approve_with_caveats")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 transition hover:bg-teal-100"
              >
                Aprovar com Ressalvas
              </button>

              <button
                type="button"
                disabled={decisionLoading}
                onClick={() => setDecisionMode("request_changes")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
              >
                <MessageSquareWarning className="h-3.5 w-3.5" />
                {canDecidePlanning
                  ? "Solicitar Ajuste no Planejamento"
                  : "Solicitar Ajuste"}
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-900">
                  {decisionMode === "request_changes"
                    ? "Detalhe os pontos de ajuste solicitados (incrementa +1 no contador de revisões)"
                    : "Registre as ressalvas para orientação da equipe"}
                </p>
              </div>
              <textarea
                rows={3}
                value={decisionComment}
                onChange={(e) => setDecisionComment(e.target.value)}
                placeholder={
                  decisionMode === "request_changes"
                    ? "Ex.: Incluir comparativo de palavras-chave transacionais e revisar intenção de busca..."
                    : "Ex.: Aprovado para seguir, apenas ajustar tom institucional no subtítulo..."
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDecisionMode(null);
                    setDecisionComment("");
                    clearFeedback();
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  disabled={decisionLoading}
                  onClick={() =>
                    void handlePlanningOrFinalDecision(
                      canDecidePlanning ? "planning" : "final",
                      decisionMode
                    )
                  }
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition disabled:opacity-60 ${
                    decisionMode === "request_changes"
                      ? "bg-amber-600 hover:bg-amber-700"
                      : "bg-teal-600 hover:bg-teal-700"
                  }`}
                >
                  {decisionLoading
                    ? "Salvando..."
                    : decisionMode === "request_changes"
                      ? "Confirmar Pedido de Ajuste"
                      : "Confirmar Aprovação c/ Ressalvas"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {role === "client" && !canDecidePlanning && !canDecideFinal && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-900">
            Status atual: {STATUS_LABELS[delivery.status] || delivery.status}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {delivery.status === "approved"
              ? "Esta entrega já foi aprovada e concluída. O histórico completo permanece disponível na linha do tempo."
              : delivery.status === "cancelled"
                ? "Esta demanda encontra-se cancelada."
                : "Nenhuma ação pendente do seu lado neste momento — nossa equipe está atuando nesta etapa."}
          </p>
        </div>
      )}

      {role === "analyst" && (
        <div className="space-y-4">
          <form
            onSubmit={handleReassign}
            className={`rounded-xl border p-4 shadow-2xs space-y-3 ${
              delivery.needs_reassignment
                ? "border-rose-300 bg-rose-50/50"
                : "border-slate-200 bg-white"
            }`}
          >
            <div className="flex items-start gap-2">
              {delivery.needs_reassignment ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              ) : (
                <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
              )}
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  {delivery.needs_reassignment
                    ? `Atenção: Demanda órfã alocada a ${
                        delivery.assignee_name || "sem responsável"
                      } (inativo)`
                    : "Redistribuir Responsável"}
                </h3>
                <p className="text-[11px] text-slate-600">
                  {delivery.needs_reassignment
                    ? "Transfira imediatamente para um analista ativo para destravar o SLA e remover o alerta operacional."
                    : "Altera o analista responsável e sincroniza a squad automaticamente."}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <select
                value={reassignAssigneeId}
                onChange={(e) => setReassignAssigneeId(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Selecionar analista ativo...</option>
                {activeAssignees.map((assignee) => (
                  <option key={assignee.id} value={String(assignee.id)}>
                    {assignee.name}
                    {assignee.squad_name ? ` (${assignee.squad_name})` : ""}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={reassignComment}
                onChange={(e) => setReassignComment(e.target.value)}
                placeholder="Motivo da redistribuição (opcional)"
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={reassignLoading}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition disabled:opacity-60 ${
                  delivery.needs_reassignment
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-slate-900 hover:bg-slate-800"
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" />
                {reassignLoading ? "Redistribuindo..." : "Assumir / Redistribuir"}
              </button>
            </div>
          </form>

          {canAnalystResubmitPlanning && (
            <form
              onSubmit={handleResubmitPlanning}
              className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 shadow-2xs space-y-3"
            >
              <div>
                <h3 className="text-xs font-bold text-amber-950">
                  Reenviar Planejamento Revisado ao Cliente
                </h3>
                <p className="text-[11px] text-amber-900/80">
                  O cliente solicitou ajustes na pauta. Atualize o prazo se necessário e reenvie para aprovação de planejamento.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Prazo Previsto
                  </label>
                  <input
                    type="date"
                    value={resubmitDueDate}
                    onChange={(e) => setResubmitDueDate(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Resumo das correções feitas
                  </label>
                  <input
                    type="text"
                    value={resubmitComment}
                    onChange={(e) => setResubmitComment(e.target.value)}
                    placeholder="Ex.: Pauta ajustada conforme feedback do cliente"
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={resubmitLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {resubmitLoading
                    ? "Reenviando..."
                    : "Reenviar Planejamento Revisado"}
                </button>
              </div>
            </form>
          )}

          {canAnalystSubmitFinal && (
            <form
              onSubmit={handleSubmitForApproval}
              className="rounded-xl border border-indigo-200 bg-white p-4 shadow-2xs space-y-3"
            >
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Enviar para Aprovação Final do Cliente
                </h3>
                <p className="text-[11px] text-slate-500">
                  Disponibilize o link final validado para mover a entrega para a fila de aprovação do cliente.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  URL do Entregável *
                </label>
                <input
                  type="url"
                  required
                  value={submitUrl}
                  onChange={(e) => setSubmitUrl(e.target.value)}
                  placeholder="https://drive.google.com/file/d/..."
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Data de Entrega
                  </label>
                  <input
                    type="date"
                    value={submitDate}
                    onChange={(e) => setSubmitDate(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Mensagem para o Cliente (opcional)
                  </label>
                  <input
                    type="text"
                    value={submitComment}
                    onChange={(e) => setSubmitComment(e.target.value)}
                    placeholder="Ex.: Versão final revisada pela squad"
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700 disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" />
                  {submitLoading
                    ? "Enviando..."
                    : "Enviar para Aprovação Final do Cliente"}
                </button>
              </div>
            </form>
          )}

          <form
            onSubmit={handleOperationalUpdate}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3"
          >
            <div className="flex items-center gap-2">
              <Settings2 className="h-4 w-4 text-slate-500" />
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Gestão Operacional (Prazo, Status & Observações)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Alterações de prazo ou status geram eventos auditáveis na linha do tempo.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Prazo Previsto
                </label>
                <input
                  type="date"
                  value={editDueDate}
                  onChange={(e) => setEditDueDate(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Status Operacional
                </label>
                <select
                  value={editStatus}
                  onChange={(e) =>
                    setEditStatus(e.target.value as DeliveryStatus)
                  }
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                >
                  {metadata?.statuses.map((st) => (
                    <option key={st.key} value={st.key}>
                      {st.label_pt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Observações Internas / Escopo
              </label>
              <textarea
                rows={2}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Justificativa no Histórico (opcional)
              </label>
              <input
                type="text"
                value={editComment}
                onChange={(e) => setEditComment(e.target.value)}
                placeholder="Ex.: Prazo renegociado em alinhamento quinzenal com o cliente"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={editLoading}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-60"
              >
                {editLoading ? "Salvando..." : "Salvar Alterações"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
