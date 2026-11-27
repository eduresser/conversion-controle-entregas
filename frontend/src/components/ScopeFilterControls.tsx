"use client";

import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { ListFilter, RotateCcw, X } from "lucide-react";
import {
  DELIVERY_TYPE_LABELS,
  QUALITY_FLAG_METADATA,
  STATUS_DOT_CLASSES,
  STATUS_LABELS,
  formatDatePtBr,
  formatYearMonthPtBr,
} from "@/lib/labels";
import type { MetadataResponse, QuickFilterKey, UserRole } from "@/lib/types";
import { splitCsvTokens, type FilterValues } from "@/lib/url-state";
import {
  DateFilterBody,
  MultiSelectFilterBody,
  NumberFilterBody,
  OwnerFilterBody,
  type SelectFilterOption,
} from "./TableColumnPopover";

export interface ActiveFilterPillItem {
  id: string;
  label: string;
  tone: "brand" | "warning";
  onClear: () => void;
}

const QUICK_FILTER_LABELS: Record<Exclude<QuickFilterKey, "all">, string> = {
  open: "Somente em aberto",
  overdue: "Em atraso agora",
  on_track: "Em aberto no prazo",
  delivered_late: "Concluídas fora do prazo",
  delivered_on_time: "Aprovadas no prazo",
  awaiting_client: "Aguardando cliente",
  needs_reassignment: "Sem responsável ativo",
  has_quality_flags: "Com ressalvas na origem",
};

function summarizeMultiLabels(prefix: string, labels: string[]): string {
  if (labels.length === 0) return "";
  if (labels.length === 1) return `${prefix}: ${labels[0]}`;
  return `${prefix}: ${labels[0]} +${labels.length - 1}`;
}

export function buildActiveFilterPills(
  values: FilterValues,
  role: UserRole,
  metadata: MetadataResponse | null,
  onChange: (patch: Partial<FilterValues>) => void,
  options: { includeSearch?: boolean; includeQuickFilter?: boolean } = {}
): ActiveFilterPillItem[] {
  const isAnalyst = role === "analyst";
  const pills: ActiveFilterPillItem[] = [];

  if (options.includeSearch && values.search.trim()) {
    pills.push({
      id: "search",
      label: `Busca: "${values.search.trim()}"`,
      tone: "brand",
      onClear: () => onChange({ search: "" }),
    });
  }

  if (values.idSearch.trim() || values.idMin || values.idMax) {
    const parts: string[] = [];
    if (values.idSearch.trim()) parts.push(`#${values.idSearch.trim().replace(/^#/, "")}`);
    if (values.idMin && values.idMax) parts.push(`${values.idMin}–${values.idMax}`);
    else if (values.idMin) parts.push(`≥ ${values.idMin}`);
    else if (values.idMax) parts.push(`≤ ${values.idMax}`);
    pills.push({
      id: "id",
      label: `ID: ${parts.join(" · ")}`,
      tone: "brand",
      onClear: () => onChange({ idSearch: "", idMin: "", idMax: "" }),
    });
  }

  if (values.titleSearch.trim()) {
    pills.push({
      id: "title",
      label: `Entrega: "${values.titleSearch.trim()}"`,
      tone: "brand",
      onClear: () => onChange({ titleSearch: "" }),
    });
  }

  if (values.hasDeliveryUrl) {
    pills.push({
      id: "has_url",
      label:
        values.hasDeliveryUrl === "yes"
          ? "Entregável: com link"
          : "Entregável: sem link",
      tone: "brand",
      onClear: () => onChange({ hasDeliveryUrl: "" }),
    });
  }

  if (isAnalyst && values.clientId) {
    const clientMap = new Map(
      (metadata?.clients || []).map((c) => [String(c.id), c.name])
    );
    const names = splitCsvTokens(values.clientId).map(
      (id) => clientMap.get(id) || `#${id}`
    );
    pills.push({
      id: "client",
      label: summarizeMultiLabels("Cliente", names),
      tone: "brand",
      onClear: () => onChange({ clientId: "" }),
    });
  }

  if (isAnalyst && values.squadId) {
    const squadMap = new Map(
      (metadata?.squads || []).map((s) => [
        String(s.id),
        s.name.replace("Squad ", ""),
      ])
    );
    const names = splitCsvTokens(values.squadId).map((id) =>
      id === "none" ? "Sem squad" : squadMap.get(id) || `Squad #${id}`
    );
    pills.push({
      id: "squad",
      label: summarizeMultiLabels("Squad", names),
      tone: "brand",
      onClear: () => onChange({ squadId: "" }),
    });
  }

  if (isAnalyst && values.assigneeId) {
    const assigneeMap = new Map(
      (metadata?.assignees || []).map((a) => [String(a.id), a.name])
    );
    const names = splitCsvTokens(values.assigneeId).map((tok) => {
      if (tok === "me") return "Minhas entregas";
      if (tok === "none") return "Sem responsável";
      if (tok === "inactive") return "Inativos";
      return assigneeMap.get(tok) || `Analista #${tok}`;
    });
    pills.push({
      id: "assignee",
      label: summarizeMultiLabels("Responsável", names),
      tone: "brand",
      onClear: () => onChange({ assigneeId: "" }),
    });
  }

  if (values.deliveryType) {
    const names = splitCsvTokens(values.deliveryType).map(
      (k) => DELIVERY_TYPE_LABELS[k] || k
    );
    pills.push({
      id: "type",
      label: summarizeMultiLabels("Tipo", names),
      tone: "brand",
      onClear: () => onChange({ deliveryType: "" }),
    });
  }

  if (values.status) {
    const names = splitCsvTokens(values.status).map(
      (k) => STATUS_LABELS[k] || k
    );
    pills.push({
      id: "status",
      label: summarizeMultiLabels("Etapa", names),
      tone: "brand",
      onClear: () => onChange({ status: "" }),
    });
  }

  if (values.requestedMonth) {
    pills.push({
      id: "month",
      label: `Solicitação: ${formatYearMonthPtBr(values.requestedMonth)}`,
      tone: "brand",
      onClear: () => onChange({ requestedMonth: "" }),
    });
  }

  if (values.requestedFrom || values.requestedTo) {
    const rangeLabel =
      values.requestedFrom && values.requestedTo
        ? `${formatDatePtBr(values.requestedFrom)} – ${formatDatePtBr(values.requestedTo)}`
        : values.requestedFrom
          ? `a partir de ${formatDatePtBr(values.requestedFrom)}`
          : `até ${formatDatePtBr(values.requestedTo)}`;
    pills.push({
      id: "req_range",
      label: `Solicitação: ${rangeLabel}`,
      tone: "brand",
      onClear: () => onChange({ requestedFrom: "", requestedTo: "" }),
    });
  }

  if (values.dueFrom || values.dueTo) {
    const rangeLabel =
      values.dueFrom && values.dueTo
        ? `${formatDatePtBr(values.dueFrom)} – ${formatDatePtBr(values.dueTo)}`
        : values.dueFrom
          ? `a partir de ${formatDatePtBr(values.dueFrom)}`
          : `até ${formatDatePtBr(values.dueTo)}`;
    pills.push({
      id: "due_range",
      label: `Prazo: ${rangeLabel}`,
      tone: "brand",
      onClear: () => onChange({ dueFrom: "", dueTo: "" }),
    });
  }

  if (values.revisionsMin || values.revisionsMax) {
    const revLabel =
      values.revisionsMin && values.revisionsMax
        ? values.revisionsMin === values.revisionsMax
          ? `${values.revisionsMin}`
          : `${values.revisionsMin}–${values.revisionsMax}`
        : values.revisionsMin
          ? `≥ ${values.revisionsMin}`
          : `≤ ${values.revisionsMax}`;
    pills.push({
      id: "revisions",
      label: `Revisões: ${revLabel}`,
      tone: "brand",
      onClear: () => onChange({ revisionsMin: "", revisionsMax: "" }),
    });
  }

  if (
    options.includeQuickFilter !== false &&
    values.quickFilter !== "all"
  ) {
    pills.push({
      id: "quick_filter",
      label: QUICK_FILTER_LABELS[values.quickFilter],
      tone:
        values.quickFilter === "has_quality_flags" ? "warning" : "brand",
      onClear: () => onChange({ quickFilter: "all" }),
    });
  }

  if (isAnalyst && values.qualityFlag) {
    const flagMeta = QUALITY_FLAG_METADATA[values.qualityFlag];
    pills.push({
      id: "quality_flag",
      label: `Ressalva: ${flagMeta?.label || values.qualityFlag}`,
      tone: "warning",
      onClear: () => onChange({ qualityFlag: "" }),
    });
  }

  return pills;
}

export function ActiveFilterPills({
  pills,
}: {
  pills: ActiveFilterPillItem[];
}) {
  if (pills.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {pills.map((pill) => (
        <span
          key={pill.id}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums ${
            pill.tone === "warning"
              ? "border-amber-200 bg-amber-50/85 text-amber-900"
              : "border-[#CDD9FF] bg-[#EEF2FF] text-[#1649FF]"
          }`}
        >
          <span className="max-w-[260px] truncate">{pill.label}</span>
          <button
            type="button"
            onClick={pill.onClear}
            aria-label={`Remover filtro ${pill.label}`}
            className="rounded-full p-0.5 hover:bg-black/10"
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
    </div>
  );
}

type FilterTabKey =
  | "client"
  | "owner"
  | "type"
  | "status"
  | "due_date"
  | "requested_date"
  | "revisions";

interface ScopeFilterPopoverButtonProps {
  role: UserRole;
  currentAssigneeId: number | null;
  metadata: MetadataResponse | null;
  values: FilterValues;
  onChange: (patch: Partial<FilterValues>) => void;
  onReset: () => void;
  activeCount: number;
  label?: string;
}

export function ScopeFilterPopoverButton({
  role,
  currentAssigneeId,
  metadata,
  values,
  onChange,
  onReset,
  activeCount,
  label = "Filtrar",
}: ScopeFilterPopoverButtonProps) {
  const isAnalyst = role === "analyst";
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [activeTab, setActiveTab] = useState<FilterTabKey>(
    isAnalyst ? "client" : "status"
  );
  const [pos, setPos] = useState<{ top: number; left: number; origin: string }>({
    top: 0,
    left: 0,
    origin: "top left",
  });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dialogId = useId();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isAnalyst && (activeTab === "client" || activeTab === "owner")) {
      setActiveTab("status");
    }
  }, [isAnalyst, activeTab]);

  const syncPosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const width = Math.min(460, window.innerWidth - 24);
    let left = rect.left;
    let origin = "top left";
    if (left + width > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - width - 12);
      origin = "top right";
    }
    setPos({ top: rect.bottom + 6, left, origin });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    syncPosition();
  }, [open, syncPosition]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (
        triggerRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", syncPosition, true);
    window.addEventListener("resize", syncPosition);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", syncPosition, true);
      window.removeEventListener("resize", syncPosition);
    };
  }, [open, syncPosition]);

  const clientOptions = useMemo<SelectFilterOption[]>(
    () =>
      (metadata?.clients || []).map((c) => ({
        value: String(c.id),
        label: c.name,
      })),
    [metadata?.clients]
  );

  const typeOptions = useMemo<SelectFilterOption[]>(
    () =>
      (metadata?.delivery_types || []).map((t) => ({
        value: t.key,
        label: t.label_pt || DELIVERY_TYPE_LABELS[t.key] || t.key,
      })),
    [metadata?.delivery_types]
  );

  const statusOptions = useMemo<SelectFilterOption[]>(
    () =>
      (metadata?.statuses || []).map((s) => ({
        value: s.key,
        label: s.label_pt || STATUS_LABELS[s.key] || s.key,
        dotClassName: STATUS_DOT_CLASSES[s.key] || "bg-slate-400",
      })),
    [metadata?.statuses]
  );

  const tabs: Array<{ key: FilterTabKey; label: string; active: boolean }> = [
    ...(isAnalyst
      ? [
          {
            key: "client" as const,
            label: "Cliente",
            active: Boolean(values.clientId),
          },
          {
            key: "owner" as const,
            label: "Responsável & Squad",
            active: Boolean(values.assigneeId || values.squadId),
          },
        ]
      : []),
    {
      key: "type",
      label: "Tipo",
      active: Boolean(values.deliveryType),
    },
    {
      key: "status",
      label: "Etapa",
      active: Boolean(values.status),
    },
    {
      key: "due_date",
      label: "Prazo",
      active: Boolean(values.dueFrom || values.dueTo),
    },
    {
      key: "requested_date",
      label: "Solicitação",
      active: Boolean(
        values.requestedMonth || values.requestedFrom || values.requestedTo
      ),
    },
    {
      key: "revisions",
      label: "Revisões",
      active: Boolean(values.revisionsMin || values.revisionsMax),
    },
  ];

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        aria-haspopup="dialog"
        onClick={() =>
          setOpen((prev) => {
            const next = !prev;
            if (next) {
              syncPosition();
            }
            return next;
          })
        }
        className={`pressable inline-flex h-8.5 items-center gap-1.5 rounded-[8px] border px-2.5 text-xs font-medium transition-colors ${
          activeCount > 0 || open
            ? "border-[#1649FF] bg-[#EEF2FF] text-[#1649FF]"
            : "border-[#E5E8EC] bg-white text-[#404555] hover:bg-[#F9FAFB]"
        }`}
      >
        <ListFilter className="h-3.5 w-3.5" />
        <span>{label}</span>
        {activeCount > 0 && (
          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#1649FF] px-1 text-[10px] font-semibold text-white tabular-nums">
            {activeCount}
          </span>
        )}
      </button>

      {mounted &&
        open &&
        createPortal(
          <div
            ref={panelRef}
            id={dialogId}
            role="dialog"
            aria-label="Filtros do recorte"
            style={
              {
                position: "fixed",
                top: `${pos.top}px`,
                left: `${pos.left}px`,
                width: `${Math.min(460, typeof window !== "undefined" ? window.innerWidth - 24 : 460)}px`,
                "--popover-origin": pos.origin,
              } as React.CSSProperties
            }
            className="column-popover z-50 overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-white text-xs text-[#404555] shadow-[0_14px_36px_rgba(14,14,16,0.14),0_2px_6px_rgba(14,14,16,0.06)]"
          >
            <div className="flex items-center justify-between border-b border-[#E5E8EC] bg-[#F9FAFB] px-3.5 py-2.5">
              <span className="font-display text-xs font-semibold text-[#23292E]">
                Filtrar por coluna
              </span>
              <div className="flex items-center gap-2">
                {activeCount > 0 && (
                  <button
                    type="button"
                    onClick={onReset}
                    className="inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[11px] font-medium text-[#1649FF] hover:bg-[#EEF2FF]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Limpar todos</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Fechar filtros"
                  className="rounded-[5px] p-0.5 text-[#8B93A4] hover:bg-[#E5E8EC]/60 hover:text-[#23292E]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12">
              <div className="flex gap-1 overflow-x-auto border-b border-[#E5E8EC] bg-[#F9FAFB]/70 p-2 sm:col-span-5 sm:flex-col sm:border-r sm:border-b-0">
                {tabs.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`flex shrink-0 items-center justify-between rounded-[6px] px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                      activeTab === tab.key
                        ? "bg-white text-[#1649FF] shadow-xs ring-1 ring-[#CDD9FF]"
                        : "text-[#404555] hover:bg-white/70 hover:text-[#23292E]"
                    }`}
                  >
                    <span>{tab.label}</span>
                    {tab.active && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#1649FF]" />
                    )}
                  </button>
                ))}
              </div>

              <div className="p-3 sm:col-span-7">
                {activeTab === "client" && isAnalyst && (
                  <MultiSelectFilterBody
                    options={clientOptions}
                    selectedCsv={values.clientId}
                    onChangeCsv={(next) => onChange({ clientId: next })}
                    searchPlaceholder="Buscar cliente..."
                  />
                )}

                {activeTab === "owner" && isAnalyst && (
                  <OwnerFilterBody
                    assignees={metadata?.assignees || []}
                    squads={metadata?.squads || []}
                    currentAssigneeId={currentAssigneeId}
                    assigneeCsv={values.assigneeId}
                    squadCsv={values.squadId}
                    onChangeAssigneeCsv={(next) =>
                      onChange({ assigneeId: next })
                    }
                    onChangeSquadCsv={(next) => onChange({ squadId: next })}
                  />
                )}

                {activeTab === "type" && (
                  <MultiSelectFilterBody
                    options={typeOptions}
                    selectedCsv={values.deliveryType}
                    onChangeCsv={(next) => onChange({ deliveryType: next })}
                  />
                )}

                {activeTab === "status" && (
                  <MultiSelectFilterBody
                    options={statusOptions}
                    selectedCsv={values.status}
                    onChangeCsv={(next) => onChange({ status: next })}
                  />
                )}

                {activeTab === "due_date" && (
                  <DateFilterBody
                    fromDate={values.dueFrom}
                    toDate={values.dueTo}
                    onChangeRange={(dueFrom, dueTo) =>
                      onChange({ dueFrom, dueTo })
                    }
                  />
                )}

                {activeTab === "requested_date" && (
                  <DateFilterBody
                    fromDate={values.requestedFrom}
                    toDate={values.requestedTo}
                    monthValue={values.requestedMonth}
                    onChangeMonth={(requestedMonth) =>
                      onChange({ requestedMonth })
                    }
                    onChangeRange={(requestedFrom, requestedTo) =>
                      onChange({ requestedFrom, requestedTo })
                    }
                  />
                )}

                {activeTab === "revisions" && (
                  <NumberFilterBody
                    minValue={values.revisionsMin}
                    maxValue={values.revisionsMax}
                    onChangeRange={(revisionsMin, revisionsMax) =>
                      onChange({ revisionsMin, revisionsMax })
                    }
                    presets={[
                      {
                        key: "any",
                        label: "Todas",
                        active: !values.revisionsMin && !values.revisionsMax,
                        onSelect: () =>
                          onChange({ revisionsMin: "", revisionsMax: "" }),
                      },
                      {
                        key: "with_rev",
                        label: "Com revisões (≥ 1)",
                        active:
                          values.revisionsMin === "1" && !values.revisionsMax,
                        onSelect: () =>
                          onChange({ revisionsMin: "1", revisionsMax: "" }),
                      },
                      {
                        key: "zero_rev",
                        label: "Sem revisões (0)",
                        active:
                          values.revisionsMin === "0" &&
                          values.revisionsMax === "0",
                        onSelect: () =>
                          onChange({ revisionsMin: "0", revisionsMax: "0" }),
                      },
                    ]}
                  />
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
