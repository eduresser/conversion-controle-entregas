"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileWarning,
  ShieldAlert,
  UserX,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { ApprovalPanel } from "@/components/ApprovalPanel";
import { TimelineList } from "@/components/TimelineList";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  APPROVAL_BADGE_CLASSES,
  APPROVAL_LABELS,
  DELIVERY_TYPE_LABELS,
  formatDatePtBr,
  getDeliveryCode,
  getSquadBadgeClasses,
  QUALITY_FLAG_METADATA,
  STATUS_BADGE_CLASSES,
  STATUS_LABELS,
} from "@/lib/labels";
import type { DeliveryDetail, MetadataResponse } from "@/lib/types";

export default function DeliveryDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, token, isHydrated, referenceDate, logout } = useAuth();

  const [delivery, setDelivery] = useState<DeliveryDetail | null>(null);
  const [metadata, setMetadata] = useState<MetadataResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorState, setErrorState] = useState<{
    status: number;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (isHydrated && (!token || !user)) {
      router.replace("/login");
    }
  }, [isHydrated, token, user, router]);

  useEffect(() => {
    if (!token || !user) {
      return;
    }
    const parsedId = Number(params?.id);
    if (!params?.id || Number.isNaN(parsedId) || parsedId <= 0) {
      setErrorState({
        status: 400,
        message: "Identificador de entrega inválido.",
      });
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setErrorState(null);

    async function loadDetailAndMeta() {
      if (!token) {
        return;
      }
      const [detailRes, metaRes] = await Promise.all([
        api.getDeliveryById(token, parsedId, referenceDate),
        api.getMetadata(token),
      ]);

      if (!active) {
        return;
      }

      setLoading(false);

      if (metaRes.ok) {
        setMetadata(metaRes.data);
      }

      if (detailRes.ok) {
        setDelivery(detailRes.data);
      } else if (detailRes.status === 401) {
        logout();
        router.replace("/login");
      } else {
        setDelivery(null);
        setErrorState({
          status: detailRes.status,
          message: detailRes.error,
        });
      }
    }

    void loadDetailAndMeta();

    return () => {
      active = false;
    };
  }, [params?.id, token, user, referenceDate, logout, router]);

  if (!isHydrated || !user || !token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <span className="text-xs font-medium text-slate-500">
          Carregando detalhes da entrega...
        </span>
      </div>
    );
  }

  const clientContract = metadata?.clients.find(
    (c) => c.id === delivery?.client_id
  );

  const isPlanningDone =
    delivery?.planning_approval_status === "approved" ||
    delivery?.planning_approval_status === "approved_with_caveats" ||
    delivery?.planning_approval_status === "not_applicable";

  const isProductionActiveOrDone =
    delivery?.status === "in_production" ||
    delivery?.status === "pending_approval" ||
    delivery?.status === "approved" ||
    (delivery?.status === "changes_requested" && isPlanningDone);

  return (
    <div className="min-h-screen bg-slate-50 pb-14">
      <AppHeader />

      <main className="mx-auto max-w-[1440px] space-y-5 px-4 pt-6 sm:px-6 lg:px-8">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition hover:text-indigo-600"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {user.role === "analyst"
              ? "Voltar para a carteira de entregas"
              : "Voltar para minhas entregas"}
          </Link>
        </div>

        {loading && !delivery && (
          <div className="space-y-4">
            <div className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-5" />
              <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-7" />
            </div>
          </div>
        )}

        {errorState && (
          <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 text-rose-600">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h1 className="mt-3 text-base font-bold text-slate-900">
              {errorState.status === 403
                ? "Acesso restrito a entregas do seu cliente"
                : "Não foi possível carregar esta entrega"}
            </h1>
            <p className="mt-1.5 text-xs text-slate-600">
              {errorState.message}
            </p>
            <Link
              href="/"
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Retornar à listagem
            </Link>
          </div>
        )}

        {delivery && (
          <>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700 tabular-nums">
                      {getDeliveryCode(delivery.legacy_id, delivery.id)}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-md px-2.5 py-0.5 text-xs font-semibold ${
                        STATUS_BADGE_CLASSES[delivery.status] ||
                        "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {STATUS_LABELS[delivery.status] || delivery.status}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {DELIVERY_TYPE_LABELS[delivery.delivery_type] ||
                        delivery.delivery_type}
                      {delivery.raw_subtype ? ` · ${delivery.raw_subtype}` : ""}
                    </span>

                    {delivery.is_currently_overdue && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-600/25 tabular-nums">
                        <AlertCircle className="h-3.5 w-3.5" />
                        Em atraso há {delivery.days_overdue} dias
                      </span>
                    )}

                    {!delivery.is_currently_overdue &&
                      delivery.is_delivered_late && (
                        <span className="inline-flex items-center rounded-md bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/25 tabular-nums">
                          Entregue +{delivery.historical_delay_days}d após prazo
                        </span>
                      )}
                  </div>

                  <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                    {delivery.title}
                  </h1>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <span>
                      Cliente:{" "}
                      <strong className="font-semibold text-slate-900">
                        {delivery.client_name}
                      </strong>
                    </span>
                    {clientContract?.contract_due_day !== null &&
                      clientContract?.contract_due_day !== undefined && (
                        <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                          SLA dia {clientContract.contract_due_day}
                        </span>
                      )}
                    {clientContract?.requires_legal_review && (
                      <span className="rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        Revisão Jurídico
                      </span>
                    )}
                    {clientContract?.requires_po_review && (
                      <span className="rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        Revisão PO
                      </span>
                    )}
                    <span className="text-slate-300">•</span>
                    <span
                      className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${getSquadBadgeClasses(
                        delivery.squad_name
                      )}`}
                    >
                      {delivery.squad_name || "Sem squad"}
                    </span>
                    {user.role === "analyst" && (
                      <>
                        {delivery.needs_reassignment ? (
                          <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-600/25">
                            <UserX className="h-3 w-3" />
                            {delivery.assignee_name
                              ? `${delivery.assignee_name} · Inativo`
                              : "Sem responsável ativo"}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-600">
                            Responsável:{" "}
                            <strong className="font-semibold text-slate-800">
                              {delivery.assignee_name || "Não atribuído"}
                            </strong>
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3 sm:grid-cols-4">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Solicitação
                    </p>
                    <p className="mt-0.5 text-xs font-bold text-slate-800 tabular-nums">
                      {formatDatePtBr(delivery.requested_date)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Prazo Previsto
                    </p>
                    <p className="mt-0.5 text-xs font-bold text-slate-900 tabular-nums">
                      {formatDatePtBr(delivery.due_date)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Data de Entrega
                    </p>
                    <p className="mt-0.5 text-xs font-bold text-slate-800 tabular-nums">
                      {formatDatePtBr(delivery.delivered_date)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Revisões
                    </p>
                    <p className="mt-0.5 text-xs font-bold text-slate-900 tabular-nums">
                      {delivery.revision_count !== null
                        ? delivery.revision_count
                        : "Inconsistente (origem)"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-5 md:grid-cols-3">
                <div
                  className={`rounded-xl border p-3.5 ${
                    delivery.status === "pending_planning"
                      ? "border-violet-300 bg-violet-50/40"
                      : "border-slate-200 bg-slate-50/50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Etapa 1 · Planejamento
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                        APPROVAL_BADGE_CLASSES[
                          delivery.planning_approval_status
                        ] || "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {APPROVAL_LABELS[delivery.planning_approval_status] ||
                        delivery.planning_approval_status}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    {delivery.planning_approval_status === "not_applicable"
                      ? "Relatórios seguem direto para produção sem pauta prévia."
                      : "Validação inicial do escopo/pauta junto ao cliente."}
                  </p>
                </div>

                <div
                  className={`rounded-xl border p-3.5 ${
                    delivery.status === "in_production" ||
                    delivery.status === "changes_requested"
                      ? "border-sky-300 bg-sky-50/40"
                      : "border-slate-200 bg-slate-50/50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Etapa 2 · Produção
                    </span>
                    {delivery.status === "approved" ||
                    delivery.status === "pending_approval" ? (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        Executada
                      </span>
                    ) : isProductionActiveOrDone ? (
                      <span className="inline-flex items-center gap-1 rounded bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                        <Clock className="h-3 w-3" />
                        Em andamento
                      </span>
                    ) : (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                        Aguardando etapa 1
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    Execução técnica, redação ou consolidação analítica pela squad.
                  </p>
                </div>

                <div
                  className={`rounded-xl border p-3.5 ${
                    delivery.status === "pending_approval"
                      ? "border-violet-300 bg-violet-50/40"
                      : "border-slate-200 bg-slate-50/50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Etapa 3 · Aprovação Final
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                        APPROVAL_BADGE_CLASSES[delivery.final_approval_status] ||
                        "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {APPROVAL_LABELS[delivery.final_approval_status] ||
                        delivery.final_approval_status}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    Homologação final do entregável pelo cliente ou pedido de revisão.
                  </p>
                </div>
              </div>

              {delivery.notes && (
                <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50 px-4 py-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Observações Registradas
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700">
                    {delivery.notes}
                  </p>
                </div>
              )}

              {user.role === "analyst" && delivery.quality_flags.length > 0 && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                  <div className="flex items-center gap-2">
                    <FileWarning className="h-4 w-4 text-amber-700" />
                    <h2 className="text-xs font-bold text-amber-950">
                      Auditoria de Saneamento da Planilha ({delivery.quality_flags.length}{" "}
                      {delivery.quality_flags.length === 1
                        ? "flag detectada"
                        : "flags detectadas"}
                      )
                    </h2>
                  </div>
                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {delivery.quality_flags.map((flag) => {
                      const meta = QUALITY_FLAG_METADATA[flag];
                      return (
                        <div
                          key={flag}
                          className="rounded-lg border border-amber-200/80 bg-white px-3 py-2 text-xs"
                        >
                          <p className="font-semibold text-amber-900">
                            {meta?.label || flag}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-600">
                            {meta?.description ||
                              "Inconsistência original identificada na importação da planilha."}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <ApprovalPanel
                  delivery={delivery}
                  role={user.role}
                  token={token}
                  referenceDate={referenceDate}
                  metadata={metadata}
                  onUpdated={setDelivery}
                />
              </div>

              <div className="lg:col-span-7">
                <TimelineList events={delivery.events} />
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
