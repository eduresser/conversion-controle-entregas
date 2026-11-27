"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  UserPlus,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  DELIVERY_TYPE_LABELS,
  STATUS_LABELS,
  describeSlaSignal,
  formatDatePtBr,
  getDeliveryCode,
} from "@/lib/labels";
import type { AssigneeOption, DeliveryItem, UserRole } from "@/lib/types";

interface ActionInboxViewProps {
  role: UserRole;
  token: string;
  referenceDate: string;
  assignees: AssigneeOption[];
  refreshTick: number;
  onSelectDelivery: (deliveryId: number) => void;
  onMutated: () => void;
}

export function ActionInboxView({
  role,
  token,
  referenceDate,
  assignees,
  refreshTick,
  onSelectDelivery,
  onMutated,
}: ActionInboxViewProps) {
  const isAnalyst = role === "analyst";
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [awaitingItems, setAwaitingItems] = useState<DeliveryItem[]>([]);
  const [orphanItems, setOrphanItems] = useState<DeliveryItem[]>([]);
  const [changesItems, setChangesItems] = useState<DeliveryItem[]>([]);
  const [overdueItems, setOverdueItems] = useState<DeliveryItem[]>([]);

  const [bulkAssigneeId, setBulkAssigneeId] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  const activeAssignees = useMemo(
    () => assignees.filter((a) => a.is_active),
    [assignees]
  );

  const loadQueues = useCallback(async () => {
    setLoading(true);
    setError(null);

    if (!isAnalyst) {
      const res = await api.listDeliveries(token, {
        page: 1,
        page_size: 100,
        awaiting_client_only: true,
        reference_date: referenceDate,
      });
      setLoading(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setAwaitingItems(res.data.items);
      return;
    }

    const [orphanRes, changesRes, overdueRes] = await Promise.all([
      api.listDeliveries(token, {
        page: 1,
        page_size: 100,
        needs_reassignment_only: true,
        reference_date: referenceDate,
      }),
      api.listDeliveries(token, {
        page: 1,
        page_size: 100,
        status: "changes_requested",
        reference_date: referenceDate,
      }),
      api.listDeliveries(token, {
        page: 1,
        page_size: 100,
        overdue_only: true,
        sort_by: "due_date",
        sort_dir: "asc",
        reference_date: referenceDate,
      }),
    ]);

    setLoading(false);
    if (!orphanRes.ok) {
      setError(orphanRes.error);
      return;
    }
    setOrphanItems(orphanRes.data.items);
    setChangesItems(changesRes.ok ? changesRes.data.items : []);
    setOverdueItems(overdueRes.ok ? overdueRes.data.items : []);
  }, [isAnalyst, token, referenceDate]);

  useEffect(() => {
    void loadQueues();
  }, [loadQueues, refreshTick]);

  const handleBulkReassignOrphans = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = Number(bulkAssigneeId);
    if (!parsed || orphanItems.length === 0) {
      return;
    }
    setBulkBusy(true);
    const res = await api.bulkReassignDeliveries(token, {
      delivery_ids: orphanItems.map((item) => item.id),
      assignee_id: parsed,
      comment: "Redistribuição em lote pela Fila de Ação.",
    });
    setBulkBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setBulkAssigneeId("");
    onMutated();
    void loadQueues();
  };

  if (loading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map((block) => (
          <div
            key={block}
            className="h-32 animate-pulse rounded-[10px] border border-[#E5E8EC] bg-white"
          />
        ))}
      </div>
    );
  }

  if (!isAnalyst) {
    const planningQueue = awaitingItems.filter(
      (item) => item.status === "pending_planning"
    );
    const finalQueue = awaitingItems.filter(
      (item) => item.status === "pending_approval"
    );

    if (awaitingItems.length === 0) {
      return (
        <div className="rounded-[10px] border border-[#E5E8EC] bg-white px-6 py-16 text-center">
          <CheckCircle2 className="mx-auto h-8 w-8 text-[#059669]" />
          <h2 className="mt-3 font-display text-base font-semibold text-[#23292E]">
            Tudo em dia por aqui
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#687082]">
            Não há planejamentos nem entregáveis aguardando sua aprovação neste
            momento. Nossa equipe segue trabalhando nas entregas em produção.
          </p>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        {error && (
          <div className="rounded-[8px] border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        {finalQueue.length > 0 && (
          <section className="overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E8EC] px-4 py-3">
              <h2 className="font-display text-sm font-semibold text-[#23292E]">
                Entregas prontas para aprovação final ({finalQueue.length})
              </h2>
            </div>
            <div className="divide-y divide-[#E5E8EC]">
              {finalQueue.map((item) => (
                <div
                  key={item.id}
                  onClick={() => onSelectDelivery(item.id)}
                  className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3.5 hover:bg-[#F9FAFB]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-[#687082] tabular-nums">
                        {getDeliveryCode(item.legacy_id, item.id)}
                      </span>
                      <span className="truncate text-sm font-medium text-[#23292E]">
                        {item.title}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#687082]">
                      {DELIVERY_TYPE_LABELS[item.delivery_type]} · Prazo{" "}
                      <span className="tabular-nums">
                        {formatDatePtBr(item.due_date)}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    {item.delivery_url && (
                      <a
                        href={item.delivery_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-[#E5E8EC] px-2.5 py-1.5 text-xs font-medium text-[#404555] hover:bg-[#F6F8F9]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Ver arquivo
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectDelivery(item.id);
                      }}
                      className="pressable rounded-[6px] bg-[#1649FF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#123CE0]"
                    >
                      Avaliar entrega
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {planningQueue.length > 0 && (
          <section className="overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E8EC] px-4 py-3">
              <h2 className="font-display text-sm font-semibold text-[#23292E]">
                Planejamentos aguardando validação ({planningQueue.length})
              </h2>
            </div>
            <div className="divide-y divide-[#E5E8EC]">
              {planningQueue.map((item) => (
                <div
                  key={item.id}
                  onClick={() => onSelectDelivery(item.id)}
                  className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3.5 hover:bg-[#F9FAFB]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-[#687082] tabular-nums">
                        {getDeliveryCode(item.legacy_id, item.id)}
                      </span>
                      <span className="truncate text-sm font-medium text-[#23292E]">
                        {item.title}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#687082]">
                      {DELIVERY_TYPE_LABELS[item.delivery_type]} · Prazo previsto{" "}
                      <span className="tabular-nums">
                        {formatDatePtBr(item.due_date)}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectDelivery(item.id);
                    }}
                    className="pressable rounded-[6px] bg-[#1649FF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#123CE0]"
                  >
                    Validar pauta
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  const totalActionable =
    orphanItems.length + changesItems.length + overdueItems.length;

  if (totalActionable === 0) {
    return (
      <div className="rounded-[10px] border border-[#E5E8EC] bg-white px-6 py-16 text-center">
        <CheckCircle2 className="mx-auto h-8 w-8 text-[#059669]" />
        <h2 className="mt-3 font-display text-base font-semibold text-[#23292E]">
          Fila operacional zerada
        </h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-[#687082]">
          Não há entregas sem responsável ativo, com ajustes pendentes ou em
          atraso na data de referência atual.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-[8px] border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {error}
        </div>
      )}

      {orphanItems.length > 0 && (
        <section className="overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E8EC] px-4 py-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#23292E]">
                Sem responsável ativo ({orphanItems.length})
              </h2>
              <p className="text-xs text-[#687082]">
                Entregas abertas sem analista ou vinculadas a analista desligado.
              </p>
            </div>

            <form
              onSubmit={handleBulkReassignOrphans}
              className="flex flex-wrap items-center gap-2"
            >
              <select
                required
                aria-label="Escolher analista para assumir todas as órfãs"
                value={bulkAssigneeId}
                onChange={(e) => setBulkAssigneeId(e.target.value)}
                className="h-8 rounded-[6px] border border-[#E5E8EC] bg-white px-2.5 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
              >
                <option value="">Redistribuir todas para...</option>
                {activeAssignees.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.name} {a.squad_name ? `· ${a.squad_name}` : ""}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={bulkBusy || !bulkAssigneeId}
                className="pressable inline-flex h-8 items-center gap-1.5 rounded-[6px] bg-[#1649FF] px-3 text-xs font-semibold text-white hover:bg-[#123CE0] disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                {bulkBusy ? "Redistribuindo..." : "Redistribuir lote"}
              </button>
            </form>
          </div>

          <div className="divide-y divide-[#E5E8EC]">
            {orphanItems.slice(0, 15).map((item) => {
              const sla = describeSlaSignal(item);
              return (
                <div
                  key={item.id}
                  onClick={() => onSelectDelivery(item.id)}
                  className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 hover:bg-[#F9FAFB]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-[#687082] tabular-nums">
                        {getDeliveryCode(item.legacy_id, item.id)}
                      </span>
                      <span className="truncate text-xs font-medium text-[#23292E]">
                        {item.title}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#687082]">
                      {item.client_name} · {STATUS_LABELS[item.status]} ·{" "}
                      {item.assignee_name
                        ? `Anterior: ${item.assignee_name}`
                        : "Sem analista"}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-xs tabular-nums ${
                      sla.tone === "danger"
                        ? "font-medium text-[#DC2626]"
                        : "text-[#687082]"
                    }`}
                  >
                    {sla.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {changesItems.length > 0 && (
        <section className="overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-white">
          <div className="flex items-center justify-between border-b border-[#E5E8EC] px-4 py-3">
            <div className="flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-[#D97706]" />
              <h2 className="font-display text-sm font-semibold text-[#23292E]">
                Ajustes solicitados pelo cliente ({changesItems.length})
              </h2>
            </div>
          </div>
          <div className="divide-y divide-[#E5E8EC]">
            {changesItems.map((item) => (
              <div
                key={item.id}
                onClick={() => onSelectDelivery(item.id)}
                className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 hover:bg-[#F9FAFB]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-[#687082] tabular-nums">
                      {getDeliveryCode(item.legacy_id, item.id)}
                    </span>
                    <span className="truncate text-xs font-medium text-[#23292E]">
                      {item.title}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#687082]">
                    {item.client_name} ·{" "}
                    {item.planning_approval_status === "rejected"
                      ? "Ajuste no planejamento"
                      : "Ajuste na entrega final"}{" "}
                    · {item.assignee_name || "Sem analista"}
                  </p>
                </div>
                <span className="shrink-0 rounded-[6px] border border-[#E5E8EC] px-2.5 py-1 text-xs font-medium text-[#23292E]">
                  Revisar
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {overdueItems.length > 0 && (
        <section className="overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-white">
          <div className="flex items-center justify-between border-b border-[#E5E8EC] px-4 py-3">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#DC2626]" />
              <h2 className="font-display text-sm font-semibold text-[#23292E]">
                Entregas abertas em atraso ({overdueItems.length})
              </h2>
            </div>
          </div>
          <div className="divide-y divide-[#E5E8EC]">
            {overdueItems.slice(0, 25).map((item) => (
              <div
                key={item.id}
                onClick={() => onSelectDelivery(item.id)}
                className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 hover:bg-[#F9FAFB]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-[#687082] tabular-nums">
                      {getDeliveryCode(item.legacy_id, item.id)}
                    </span>
                    <span className="truncate text-xs font-medium text-[#23292E]">
                      {item.title}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#687082]">
                    {item.client_name} · {STATUS_LABELS[item.status]} ·{" "}
                    {item.assignee_name || "Sem analista"}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#DC2626] tabular-nums">
                  <AlertCircle className="h-3.5 w-3.5" />
                  +{item.days_overdue}d ({formatDatePtBr(item.due_date)})
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
