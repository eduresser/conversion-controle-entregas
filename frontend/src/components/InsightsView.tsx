"use client";

import React from "react";
import { ArrowUpRight, Database } from "lucide-react";
import {
  QUALITY_FLAG_METADATA,
  STATUS_DOT_CLASSES,
  formatYearMonthPtBr,
} from "@/lib/labels";
import type {
  DashboardSummaryResponse,
  MetadataResponse,
  QuickFilterKey,
  UserRole,
} from "@/lib/types";

interface InsightsViewProps {
  role: UserRole;
  summary: DashboardSummaryResponse | null;
  metadata: MetadataResponse | null;
  loading: boolean;
  onJumpToFilter: (patch: {
    clientId?: string;
    squadId?: string;
    deliveryType?: string;
    status?: string;
    quickFilter?: QuickFilterKey;
  }) => void;
}

export function InsightsView({
  role,
  summary,
  metadata,
  loading,
  onJumpToFilter,
}: InsightsViewProps) {
  const isAnalyst = role === "analyst";

  if (loading && !summary) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-[10px] border border-[#E5E8EC] bg-white" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="h-64 animate-pulse rounded-[10px] border border-[#E5E8EC] bg-white" />
          <div className="h-64 animate-pulse rounded-[10px] border border-[#E5E8EC] bg-white" />
        </div>
      </div>
    );
  }

  if (!summary) {
    return null;
  }

  const maxTrendCount = Math.max(
    1,
    ...summary.monthly_trend.map((m) =>
      Math.max(m.requested_count, m.approved_count)
    )
  );

  const maxStatusCount = Math.max(
    1,
    ...summary.by_status.map((s) => s.count)
  );

  const squadIdByName = new Map(
    (metadata?.squads || []).map((sq) => [sq.name, String(sq.id)])
  );

  const anomalyEntries = summary.import_batch
    ? Object.entries(summary.import_batch.anomalies_summary).sort(
        (a, b) => b[1] - a[1]
      )
    : [];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-[#E5E8EC] lg:grid-cols-4">
        <div className="bg-white px-4 py-3.5">
          <p className="text-xs font-medium text-[#687082]">
            Entregas aprovadas no prazo
          </p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-[#23292E] tabular-nums">
            {summary.on_time_rate_pct !== null
              ? `${summary.on_time_rate_pct}%`
              : "—"}
          </p>
          <p className="mt-0.5 text-[11px] text-[#8B93A4]">
            {summary.approved_total} concluídas ·{" "}
            {summary.delivered_late_historical} com atraso histórico
          </p>
        </div>

        <div className="bg-white px-4 py-3.5">
          <p className="text-xs font-medium text-[#687082]">
            Tempo médio de ciclo (lead time)
          </p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-[#23292E] tabular-nums">
            {summary.avg_lead_time_days !== null
              ? `${summary.avg_lead_time_days} dias`
              : "—"}
          </p>
          <p className="mt-0.5 text-[11px] text-[#8B93A4]">
            Da solicitação até o envio ao cliente
          </p>
        </div>

        <div className="bg-white px-4 py-3.5">
          <p className="text-xs font-medium text-[#687082]">
            Passivo em atraso vs. histórico
          </p>
          <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
            <span
              className={`font-display text-2xl font-semibold ${
                summary.currently_overdue > 0
                  ? "text-[#DC2626]"
                  : "text-[#23292E]"
              }`}
            >
              {summary.currently_overdue}
            </span>
            <span className="text-xs text-[#8B93A4]">
              abertas / {summary.delivered_late_historical} passadas
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[#8B93A4]">
            Separação entre risco aberto e concluídas
          </p>
        </div>

        <div className="bg-white px-4 py-3.5">
          <p className="text-xs font-medium text-[#687082]">
            Média de revisões por entrega
          </p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-[#23292E] tabular-nums">
            {summary.avg_revisions !== null ? summary.avg_revisions : "—"}
          </p>
          <p className="mt-0.5 text-[11px] text-[#8B93A4]">
            {summary.awaiting_client_action} aguardando decisão atual
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rounded-[10px] border border-[#E5E8EC] bg-white p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#23292E]">
                Evolução mensal de entregas
              </h2>
              <p className="text-xs text-[#687082]">
                Demandas solicitadas por mês e proporção concluída dentro vs.
                fora do prazo
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#687082]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-xs bg-slate-200" />
                Solicitadas
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-xs bg-[#1649FF]" />
                No prazo
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-xs bg-amber-400" />
                Com atraso
              </span>
            </div>
          </div>

          {summary.monthly_trend.length === 0 ? (
            <p className="py-12 text-center text-xs text-[#8B93A4]">
              Sem dados históricos para o recorte selecionado.
            </p>
          ) : (
            <div className="mt-6 flex h-48 items-end gap-2 sm:gap-3">
              {summary.monthly_trend.map((month) => {
                const reqHeight = Math.max(
                  6,
                  Math.round((month.requested_count / maxTrendCount) * 140)
                );
                const onTimeHeight = Math.round(
                  (month.on_time_approved_count / maxTrendCount) * 140
                );
                const lateHeight = Math.round(
                  (month.late_approved_count / maxTrendCount) * 140
                );

                return (
                  <div
                    key={month.year_month}
                    className="group flex min-w-0 flex-1 flex-col items-center"
                    title={`${formatYearMonthPtBr(month.year_month)}: ${month.requested_count} solicitadas · ${month.on_time_approved_count} no prazo · ${month.late_approved_count} com atraso`}
                  >
                    <span className="mb-1 text-[10px] font-medium text-[#687082] opacity-0 transition-opacity group-hover:opacity-100 tabular-nums">
                      {month.requested_count}
                    </span>
                    <div className="flex items-end gap-1">
                      <div
                        style={{ height: `${reqHeight}px` }}
                        className="w-2.5 rounded-t-[3px] bg-slate-200 sm:w-3"
                      />
                      <div className="flex w-2.5 flex-col justify-end overflow-hidden rounded-t-[3px] sm:w-3">
                        {lateHeight > 0 && (
                          <div
                            style={{ height: `${lateHeight}px` }}
                            className="w-full bg-amber-400"
                          />
                        )}
                        {onTimeHeight > 0 && (
                          <div
                            style={{ height: `${onTimeHeight}px` }}
                            className="w-full bg-[#1649FF]"
                          />
                        )}
                      </div>
                    </div>
                    <span className="mt-2 truncate text-[10px] text-[#687082] tabular-nums">
                      {formatYearMonthPtBr(month.year_month)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-[10px] border border-[#E5E8EC] bg-white p-5 lg:col-span-5">
          <h2 className="font-display text-sm font-semibold text-[#23292E]">
            Distribuição por etapa do fluxo
          </h2>
          <p className="text-xs text-[#687082]">
            Clique em qualquer etapa para abrir as entregas correspondentes
          </p>

          <div className="mt-4 space-y-2.5">
            {summary.by_status.map((st) => {
              const widthPct = Math.max(
                st.count > 0 ? 3 : 0,
                Math.round((st.count / maxStatusCount) * 100)
              );
              return (
                <button
                  key={st.status}
                  type="button"
                  onClick={() => onJumpToFilter({ status: st.status })}
                  className="group block w-full rounded-[8px] p-1.5 text-left hover:bg-[#F6F8F9]"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#23292E] group-hover:text-[#1649FF]">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          STATUS_DOT_CLASSES[st.status] || "bg-slate-400"
                        }`}
                      />
                      {st.label_pt}
                    </span>
                    <span className="font-medium text-[#404555] tabular-nums">
                      {st.count}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F1F3F6]">
                    <div
                      style={{ width: `${widthPct}%` }}
                      className="h-full rounded-full bg-[#23292E] group-hover:bg-[#1649FF]"
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section
          className={`rounded-[10px] border border-[#E5E8EC] bg-white p-5 ${
            isAnalyst ? "lg:col-span-5" : "lg:col-span-12"
          }`}
        >
          <h2 className="font-display text-sm font-semibold text-[#23292E]">
            Volume e pontualidade por tipo de entrega
          </h2>
          <p className="text-xs text-[#687082]">
            Relatórios seguem direto para produção; Análises e Conteúdos exigem
            validação prévia de planejamento
          </p>

          <div className="mt-4 divide-y divide-[#E5E8EC]">
            {summary.by_delivery_type.map((item) => (
              <button
                key={item.delivery_type}
                type="button"
                onClick={() =>
                  onJumpToFilter({ deliveryType: item.delivery_type })
                }
                className="flex w-full items-center justify-between gap-3 py-3 text-left hover:bg-[#F9FAFB]"
              >
                <div>
                  <p className="text-xs font-semibold text-[#23292E]">
                    {item.label_pt}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#687082] tabular-nums">
                    {item.open_deliveries} em aberto ·{" "}
                    {item.delivered_late_historical} concluídas fora do prazo
                  </p>
                </div>
                <div className="flex items-center gap-3 tabular-nums">
                  {item.currently_overdue > 0 && (
                    <span className="text-xs font-medium text-[#DC2626]">
                      {item.currently_overdue} atrasadas
                    </span>
                  )}
                  <span className="font-display text-base font-semibold text-[#23292E]">
                    {item.total_deliveries}
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-[#8B93A4]" />
                </div>
              </button>
            ))}
          </div>
        </section>

        {isAnalyst && (
          <section className="rounded-[10px] border border-[#E5E8EC] bg-white p-5 lg:col-span-7">
            <h2 className="font-display text-sm font-semibold text-[#23292E]">
              Carga operacional por Squad
            </h2>
            <p className="text-xs text-[#687082]">
              Comparativo de entregas em aberto, atrasos ativos e demandas sem
              responsável
            </p>

            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5E8EC] text-[11px] font-medium text-[#687082]">
                    <th className="pb-2 font-medium">Squad</th>
                    <th className="pb-2 text-right font-medium">Total</th>
                    <th className="pb-2 text-right font-medium">Em aberto</th>
                    <th className="pb-2 text-right font-medium">Atrasadas</th>
                    <th className="pb-2 text-right font-medium">
                      Sem responsável
                    </th>
                    <th className="pb-2 text-right font-medium">
                      Atraso hist.
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E8EC] tabular-nums">
                  {summary.by_squad.map((sq) => {
                    const sqId = squadIdByName.get(sq.squad_name);
                    return (
                      <tr
                        key={sq.squad_name}
                        onClick={() => {
                          if (sqId) {
                            onJumpToFilter({ squadId: sqId });
                          }
                        }}
                        className={
                          sqId
                            ? "cursor-pointer hover:bg-[#F9FAFB]"
                            : undefined
                        }
                      >
                        <td className="py-2.5 font-medium text-[#23292E]">
                          {sq.squad_name}
                        </td>
                        <td className="py-2.5 text-right text-[#404555]">
                          {sq.total_deliveries}
                        </td>
                        <td className="py-2.5 text-right text-[#404555]">
                          {sq.open_deliveries}
                        </td>
                        <td
                          className={`py-2.5 text-right font-medium ${
                            sq.currently_overdue > 0
                              ? "text-[#DC2626]"
                              : "text-[#8B93A4]"
                          }`}
                        >
                          {sq.currently_overdue}
                        </td>
                        <td
                          className={`py-2.5 text-right font-medium ${
                            sq.needs_reassignment > 0
                              ? "text-[#DC2626]"
                              : "text-[#8B93A4]"
                          }`}
                        >
                          {sq.needs_reassignment}
                        </td>
                        <td className="py-2.5 text-right text-[#687082]">
                          {sq.delivered_late_historical}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      {isAnalyst && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="rounded-[10px] border border-[#E5E8EC] bg-white p-5 lg:col-span-7">
            <h2 className="font-display text-sm font-semibold text-[#23292E]">
              Clientes com maior atenção operacional
            </h2>
            <p className="text-xs text-[#687082]">
              Ordenados por entregas vencidas em aberto e pendências de
              validação
            </p>

            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5E8EC] text-[11px] font-medium text-[#687082]">
                    <th className="pb-2 font-medium">Cliente</th>
                    <th className="pb-2 text-right font-medium">Em aberto</th>
                    <th className="pb-2 text-right font-medium">Em atraso</th>
                    <th className="pb-2 text-right font-medium">
                      Aguard. cliente
                    </th>
                    <th className="pb-2 text-right font-medium">% no prazo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E8EC] tabular-nums">
                  {summary.top_clients.map((client) => (
                    <tr
                      key={client.client_id}
                      onClick={() =>
                        onJumpToFilter({ clientId: String(client.client_id) })
                      }
                      className="cursor-pointer hover:bg-[#F9FAFB]"
                    >
                      <td className="py-2.5 font-medium text-[#23292E]">
                        {client.client_name}
                      </td>
                      <td className="py-2.5 text-right text-[#404555]">
                        {client.open_deliveries}
                      </td>
                      <td
                        className={`py-2.5 text-right font-medium ${
                          client.currently_overdue > 0
                            ? "text-[#DC2626]"
                            : "text-[#8B93A4]"
                        }`}
                      >
                        {client.currently_overdue}
                      </td>
                      <td className="py-2.5 text-right text-[#404555]">
                        {client.awaiting_client_action}
                      </td>
                      <td className="py-2.5 text-right text-[#687082]">
                        {client.on_time_rate_pct !== null
                          ? `${client.on_time_rate_pct}%`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-[10px] border border-[#E5E8EC] bg-white p-5 lg:col-span-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-[#23292E]">
                  Qualidade e saneamento da origem
                </h2>
                <p className="text-xs text-[#687082]">
                  Rastreabilidade automática da importação da planilha legada
                </p>
              </div>
              <Database className="h-4 w-4 shrink-0 text-[#1649FF]" />
            </div>

            {summary.import_batch ? (
              <>
                <div className="mt-4 grid grid-cols-3 gap-2 rounded-[8px] bg-[#F6F8F9] p-3 text-center tabular-nums">
                  <div>
                    <p className="text-[11px] text-[#687082]">Linhas brutas</p>
                    <p className="mt-0.5 font-display text-base font-semibold text-[#23292E]">
                      {summary.import_batch.raw_row_count}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#687082]">Únicas</p>
                    <p className="mt-0.5 font-display text-base font-semibold text-[#23292E]">
                      {summary.import_batch.deduplicated_row_count}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#687082]">Com ressalva</p>
                    <p className="mt-0.5 font-display text-base font-semibold text-[#D97706]">
                      {summary.quality_anomalies_count}
                    </p>
                  </div>
                </div>

                <div className="mt-3 max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {anomalyEntries.map(([flag, count]) => {
                    const meta = QUALITY_FLAG_METADATA[flag];
                    return (
                      <div
                        key={flag}
                        className="flex items-center justify-between gap-2 text-xs"
                        title={meta?.description || flag}
                      >
                        <span className="truncate text-[#404555]">
                          {meta?.label || flag}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] font-medium text-[#23292E] tabular-nums">
                          {count}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onJumpToFilter({ quickFilter: "has_quality_flags" })
                  }
                  className="pressable mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-[8px] border border-[#E5E8EC] bg-white py-2 text-xs font-medium text-[#23292E] hover:bg-[#F6F8F9]"
                >
                  <span>Inspecionar entregas com ressalva na tabela</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <p className="mt-6 text-xs text-[#8B93A4]">
                Nenhum lote de importação registrado neste ambiente.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
