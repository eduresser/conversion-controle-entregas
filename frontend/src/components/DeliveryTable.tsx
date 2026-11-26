"use client";

import React from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  FileWarning,
  UserX,
} from "lucide-react";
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
import type {
  ClientOption,
  DeliveryItem,
  PaginatedDeliveriesResponse,
  UserRole,
} from "@/lib/types";

interface DeliveryTableProps {
  data: PaginatedDeliveriesResponse | null;
  loading: boolean;
  role: UserRole;
  clientsById: Record<number, ClientOption>;
  onPageChange: (nextPage: number) => void;
}

function renderSlaBadge(item: DeliveryItem) {
  if (item.status === "cancelled") {
    return (
      <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
        Cancelada
      </span>
    );
  }
  if (item.is_currently_overdue) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-600/25 tabular-nums">
        <AlertCircle className="h-3 w-3" />
        Em atraso há {item.days_overdue}d
      </span>
    );
  }
  if (item.is_delivered_late) {
    return (
      <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/25 tabular-nums">
        Entregue +{item.historical_delay_days}d após prazo
      </span>
    );
  }
  if (item.status === "approved") {
    return (
      <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
        Concluída no prazo
      </span>
    );
  }
  if (!item.due_date) {
    return (
      <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
        Sem prazo na origem
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 ring-1 ring-inset ring-sky-600/20">
      No prazo
    </span>
  );
}

export function DeliveryTable({
  data,
  loading,
  role,
  clientsById,
  onPageChange,
}: DeliveryTableProps) {
  if (loading && !data) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-12 animate-pulse rounded-lg bg-slate-100"
            />
          ))}
        </div>
      </div>
    );
  }

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const page = data?.page ?? 1;
  const totalPages = data?.total_pages ?? 0;

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
        <p className="text-sm font-semibold text-slate-900">
          Nenhuma entrega encontrada para os filtros selecionados
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Ajuste a busca ou limpe os filtros rápidos para visualizar outras demandas da carteira.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5">
        <p className="text-xs text-slate-600 tabular-nums">
          Exibindo{" "}
          <strong className="font-semibold text-slate-900">{items.length}</strong>{" "}
          de <strong className="font-semibold text-slate-900">{total}</strong>{" "}
          entregas
          {loading ? " · atualizando..." : ""}
        </p>
        <p className="text-[11px] text-slate-500 tabular-nums">
          SLA calculado em referência a{" "}
          <strong className="font-semibold text-slate-700">
            {formatDatePtBr(data?.reference_date)}
          </strong>
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead className="bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-3.5 py-2.5">ID</th>
              <th className="px-3.5 py-2.5">Entrega</th>
              {role === "analyst" && <th className="px-3.5 py-2.5">Cliente</th>}
              <th className="px-3.5 py-2.5">Tipo</th>
              <th className="px-3.5 py-2.5">
                {role === "analyst" ? "Squad & Responsável" : "Squad"}
              </th>
              <th className="px-3.5 py-2.5">Prazos</th>
              <th className="px-3.5 py-2.5">SLA</th>
              <th className="px-3.5 py-2.5">Status & Aprovações</th>
              <th className="px-3.5 py-2.5 text-center">Rev.</th>
              <th className="px-3.5 py-2.5 text-right">Detalhe</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {items.map((item) => {
              const clientInfo = clientsById[item.client_id];
              const awaitingClient =
                item.status === "pending_planning" ||
                item.status === "pending_approval";
              const flagTooltip = item.quality_flags
                .map(
                  (fl) => QUALITY_FLAG_METADATA[fl]?.label || fl
                )
                .join(" · ");

              return (
                <tr
                  key={item.id}
                  className="transition hover:bg-slate-50/90"
                >
                  <td className="whitespace-nowrap px-3.5 py-3 font-mono text-xs font-semibold text-slate-600 tabular-nums">
                    {getDeliveryCode(item.legacy_id, item.id)}
                  </td>

                  <td className="max-w-[290px] px-3.5 py-3">
                    <Link
                      href={`/deliveries/${item.id}`}
                      className="block font-semibold text-slate-900 hover:text-indigo-600"
                    >
                      <span className="line-clamp-2">{item.title}</span>
                    </Link>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {item.raw_subtype && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          {item.raw_subtype}
                        </span>
                      )}
                      {role === "analyst" && item.quality_flags.length > 0 && (
                        <span
                          title={`Saneamento da planilha: ${flagTooltip}`}
                          className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20"
                        >
                          <FileWarning className="h-2.5 w-2.5" />
                          {item.quality_flags.length}{" "}
                          {item.quality_flags.length === 1 ? "alerta" : "alertas"}
                        </span>
                      )}
                    </div>
                  </td>

                  {role === "analyst" && (
                    <td className="whitespace-nowrap px-3.5 py-3">
                      <div className="font-medium text-slate-800">
                        {item.client_name}
                      </div>
                      {clientInfo &&
                        (clientInfo.contract_due_day !== null ||
                          clientInfo.requires_legal_review ||
                          clientInfo.requires_po_review) && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {clientInfo.contract_due_day !== null && (
                              <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                                SLA dia {clientInfo.contract_due_day}
                              </span>
                            )}
                            {clientInfo.requires_legal_review && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                Jurídico
                              </span>
                            )}
                            {clientInfo.requires_po_review && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                PO
                              </span>
                            )}
                          </div>
                        )}
                    </td>
                  )}

                  <td className="whitespace-nowrap px-3.5 py-3">
                    <span className="font-medium text-slate-700">
                      {DELIVERY_TYPE_LABELS[item.delivery_type] ||
                        item.delivery_type}
                    </span>
                  </td>

                  <td className="whitespace-nowrap px-3.5 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <span
                        className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${getSquadBadgeClasses(
                          item.squad_name
                        )}`}
                      >
                        {item.squad_name || "Sem squad"}
                      </span>

                      {role === "analyst" && (
                        <>
                          {item.needs_reassignment ? (
                            <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-600/25">
                              <UserX className="h-3 w-3" />
                              {item.assignee_name
                                ? `${item.assignee_name} · Inativo`
                                : "Sem responsável"}
                            </span>
                          ) : item.assignee_is_active === false ? (
                            <span className="text-[11px] text-slate-500">
                              {item.assignee_name} (inativo · concluída)
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-slate-700">
                              {item.assignee_name || "Não atribuído"}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </td>

                  <td className="whitespace-nowrap px-3.5 py-3 text-[11px] text-slate-600 tabular-nums">
                    <div>
                      <span className="text-slate-400">Solic.: </span>
                      {formatDatePtBr(item.requested_date)}
                    </div>
                    <div>
                      <span className="text-slate-400">Prazo: </span>
                      <strong className="font-semibold text-slate-800">
                        {formatDatePtBr(item.due_date)}
                      </strong>
                    </div>
                    {item.delivered_date && (
                      <div>
                        <span className="text-slate-400">Entr.: </span>
                        {formatDatePtBr(item.delivered_date)}
                      </div>
                    )}
                  </td>

                  <td className="whitespace-nowrap px-3.5 py-3">
                    {renderSlaBadge(item)}
                  </td>

                  <td className="whitespace-nowrap px-3.5 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          STATUS_BADGE_CLASSES[item.status] ||
                          "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {STATUS_LABELS[item.status] || item.status}
                      </span>
                      <div className="flex items-center gap-1 text-[10px]">
                        <span
                          className={`rounded px-1.5 py-0.5 font-medium ${
                            APPROVAL_BADGE_CLASSES[
                              item.planning_approval_status
                            ] || "bg-slate-100 text-slate-600"
                          }`}
                          title="Status da aprovação de planejamento"
                        >
                          Plan:{" "}
                          {APPROVAL_LABELS[item.planning_approval_status] ||
                            item.planning_approval_status}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-medium ${
                            APPROVAL_BADGE_CLASSES[item.final_approval_status] ||
                            "bg-slate-100 text-slate-600"
                          }`}
                          title="Status da aprovação final"
                        >
                          Final:{" "}
                          {APPROVAL_LABELS[item.final_approval_status] ||
                            item.final_approval_status}
                        </span>
                      </div>
                    </div>
                  </td>

                  <td className="whitespace-nowrap px-3.5 py-3 text-center font-medium text-slate-700 tabular-nums">
                    {item.revision_count !== null ? (
                      <span
                        className={
                          item.revision_count > 0
                            ? "rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-800"
                            : "text-slate-500"
                        }
                      >
                        {item.revision_count}
                      </span>
                    ) : (
                      <span
                        title="Valor inconsistente na planilha original saneado para nulo"
                        className="text-slate-400"
                      >
                        —
                      </span>
                    )}
                  </td>

                  <td className="whitespace-nowrap px-3.5 py-3 text-right">
                    <Link
                      href={`/deliveries/${item.id}`}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                        role === "client" && awaitingClient
                          ? "bg-violet-600 text-white shadow-2xs hover:bg-violet-700"
                          : "border border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
                      }`}
                    >
                      {role === "client" && awaitingClient
                        ? "Avaliar"
                        : "Detalhes"}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/60 px-4 py-2.5">
          <p className="text-xs text-slate-600 tabular-nums">
            Página <strong className="font-semibold text-slate-900">{page}</strong>{" "}
            de{" "}
            <strong className="font-semibold text-slate-900">
              {totalPages}
            </strong>
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Anterior
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Próxima
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
