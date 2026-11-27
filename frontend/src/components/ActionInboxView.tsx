"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FileCheck2,
  ListChecks,
  Loader2,
  RefreshCw,
  Send,
  UserPlus,
  UserX,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  DELIVERY_TYPE_LABELS,
  STATUS_DOT_CLASSES,
  STATUS_LABELS,
  describeSlaSignal,
  formatDatePtBr,
  getDeliveryCode,
} from "@/lib/labels";
import { mergeUniqueById, planWindowReload } from "@/lib/lazy-list";
import type {
  AssigneeOption,
  DeliveryItem,
  DeliveryListQuery,
  InboxSectionKey,
  UserRole,
} from "@/lib/types";
import { useInfiniteScroll } from "@/lib/use-infinite-scroll";

const INBOX_BATCH_SIZE = 25;

interface ActionInboxViewProps {
  role: UserRole;
  token: string;
  referenceDate: string;
  assignees: AssigneeOption[];
  selectedDeliveryId?: number | null;
  activeSection?: InboxSectionKey | null;
  refreshTick: number;
  onSelectDelivery: (deliveryId: number) => void;
  onChangeSection?: (section: InboxSectionKey | null) => void;
  onVisibleIdsChange?: (ids: number[]) => void;
  onMutated: () => void;
}

type SectionKey =
  | "analyst-orphans"
  | "analyst-planning-changes"
  | "analyst-production"
  | "analyst-final-changes"
  | "client-planning"
  | "client-final";

interface QueueBucket {
  items: DeliveryItem[];
  total: number;
  nextPage: number;
  loadingMore: boolean;
}

function createEmptyBuckets(): Record<SectionKey, QueueBucket> {
  return {
    "analyst-orphans": { items: [], total: 0, nextPage: 1, loadingMore: false },
    "analyst-planning-changes": {
      items: [],
      total: 0,
      nextPage: 1,
      loadingMore: false,
    },
    "analyst-production": {
      items: [],
      total: 0,
      nextPage: 1,
      loadingMore: false,
    },
    "analyst-final-changes": {
      items: [],
      total: 0,
      nextPage: 1,
      loadingMore: false,
    },
    "client-planning": { items: [], total: 0, nextPage: 1, loadingMore: false },
    "client-final": { items: [], total: 0, nextPage: 1, loadingMore: false },
  };
}

interface CollapsibleActionSectionProps {
  id: SectionKey;
  stepNumber: number;
  title: string;
  subtitle: string;
  count: number;
  loadedCount: number;
  loadingMore: boolean;
  onLoadMore: (sectionId: SectionKey) => void;
  icon: React.ReactNode;
  badgeTone?: "neutral" | "danger" | "warning" | "primary";
  isOpen: boolean;
  onToggle: () => void;
  toolbar?: React.ReactNode;
  children: React.ReactNode;
}

function CollapsibleActionSection({
  id,
  stepNumber,
  title,
  subtitle,
  count,
  loadedCount,
  loadingMore,
  onLoadMore,
  icon,
  badgeTone = "neutral",
  isOpen,
  onToggle,
  toolbar,
  children,
}: CollapsibleActionSectionProps) {
  const panelId = `action-queue-panel-${id}`;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const hasMore = loadedCount < count;

  const handleLoadMore = useCallback(() => {
    onLoadMore(id);
  }, [onLoadMore, id]);

  const sentinelRef = useInfiniteScroll({
    hasMore,
    loading: loadingMore,
    onLoadMore: handleLoadMore,
    rootRef: scrollRef,
    rootMargin: "180px",
    enabled: isOpen,
  });

  const badgeClasses =
    badgeTone === "danger"
      ? "border-rose-200 bg-rose-50 text-[#DC2626]"
      : badgeTone === "warning"
        ? "border-amber-200 bg-amber-50 text-[#D97706]"
        : badgeTone === "primary"
          ? "border-[#CDD9FF] bg-[#EEF2FF] text-[#1649FF]"
          : "border-[#E5E8EC] bg-[#F6F8F9] text-[#23292E]";

  return (
    <section className="overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-white transition-colors">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={onToggle}
        className={`flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1649FF]/30 ${
          isOpen ? "border-b border-[#E5E8EC] bg-[#F9FAFB]/60" : ""
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[#E5E8EC] bg-[#F6F8F9]">
            {icon}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded bg-[#F1F3F6] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#687082] tabular-nums">
                ETAPA {stepNumber}
              </span>
              <h2 className="font-display text-sm font-semibold text-[#23292E]">
                {title}
              </h2>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${badgeClasses}`}
              >
                {count}
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs text-[#687082]">{subtitle}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 text-xs font-medium text-[#687082]">
          <span className="hidden sm:inline">
            {isOpen ? "Recolher tabela" : "Ver tabela"}
          </span>
          <ChevronDown
            className={`h-4 w-4 text-[#687082] transition-transform duration-150 ${
              isOpen ? "rotate-180 text-[#23292E]" : ""
            }`}
          />
        </div>
      </button>

      {isOpen && (
        <div id={panelId}>
          {toolbar && (
            <div className="border-b border-[#E5E8EC] bg-[#F9FAFB] px-4 py-2.5">
              {toolbar}
            </div>
          )}
          <div
            ref={scrollRef}
            className="max-h-[460px] overflow-x-auto overflow-y-auto"
          >
            {children}
            {(hasMore || loadingMore) && (
              <div
                ref={sentinelRef}
                className="flex items-center justify-center border-t border-[#E5E8EC] bg-[#F9FAFB]/60 px-4 py-2.5 text-xs text-[#687082]"
              >
                {loadingMore ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1649FF]" />
                    <span>Carregando mais entregas...</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    className="font-medium text-[#687082] hover:text-[#1649FF] tabular-nums"
                  >
                    Exibindo {loadedCount} de {count} · Carregar mais
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

const SECTION_ID_TO_URL_KEY: Record<SectionKey, Exclude<InboxSectionKey, "all">> = {
  "analyst-orphans": "orphans",
  "analyst-planning-changes": "planning_changes",
  "analyst-production": "production",
  "analyst-final-changes": "final_changes",
  "client-planning": "planning",
  "client-final": "final",
};

const URL_KEY_TO_SECTION_ID: Record<Exclude<InboxSectionKey, "all">, SectionKey> = {
  orphans: "analyst-orphans",
  planning_changes: "analyst-planning-changes",
  production: "analyst-production",
  final_changes: "analyst-final-changes",
  planning: "client-planning",
  final: "client-final",
};

function buildSectionQuery(
  sectionKey: SectionKey,
  referenceDate: string
): Omit<DeliveryListQuery, "page" | "page_size"> {
  switch (sectionKey) {
    case "analyst-orphans":
      return {
        needs_reassignment_only: true,
        sort_by: "due_date",
        sort_dir: "asc",
        reference_date: referenceDate,
      };
    case "analyst-planning-changes":
      return {
        has_active_assignee_only: true,
        status: "changes_requested",
        changes_scope: "planning",
        sort_by: "due_date",
        sort_dir: "asc",
        reference_date: referenceDate,
      };
    case "analyst-production":
      return {
        has_active_assignee_only: true,
        status: "in_production",
        sort_by: "due_date",
        sort_dir: "asc",
        reference_date: referenceDate,
      };
    case "analyst-final-changes":
      return {
        has_active_assignee_only: true,
        status: "changes_requested",
        changes_scope: "final",
        sort_by: "due_date",
        sort_dir: "asc",
        reference_date: referenceDate,
      };
    case "client-planning":
      return {
        status: "pending_planning",
        sort_by: "due_date",
        sort_dir: "asc",
        reference_date: referenceDate,
      };
    case "client-final":
      return {
        status: "pending_approval",
        sort_by: "due_date",
        sort_dir: "asc",
        reference_date: referenceDate,
      };
  }
}

export function ActionInboxView({
  role,
  token,
  referenceDate,
  assignees,
  selectedDeliveryId = null,
  activeSection = null,
  refreshTick,
  onSelectDelivery,
  onChangeSection,
  onVisibleIdsChange,
  onMutated,
}: ActionInboxViewProps) {
  const isAnalyst = role === "analyst";
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [buckets, setBuckets] =
    useState<Record<SectionKey, QueueBucket>>(createEmptyBuckets);

  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const [bulkAssigneeId, setBulkAssigneeId] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  const bucketsRef = useRef(buckets);
  bucketsRef.current = buckets;
  const loadingMoreGuardRef = useRef<Record<SectionKey, boolean>>({
    "analyst-orphans": false,
    "analyst-planning-changes": false,
    "analyst-production": false,
    "analyst-final-changes": false,
    "client-planning": false,
    "client-final": false,
  });
  const cycleRef = useRef(0);
  const prevScopeSignatureRef = useRef<string | null>(null);
  const prevRefreshTickRef = useRef<number>(refreshTick);

  const roleSectionKeys = useMemo<SectionKey[]>(
    () =>
      isAnalyst
        ? [
            "analyst-orphans",
            "analyst-planning-changes",
            "analyst-production",
            "analyst-final-changes",
          ]
        : ["client-planning", "client-final"],
    [isAnalyst]
  );

  const activeAssignees = useMemo(
    () => assignees.filter((a) => a.is_active),
    [assignees]
  );

  const availableSectionIds = useMemo<SectionKey[]>(
    () => roleSectionKeys.filter((key) => buckets[key].total > 0),
    [roleSectionKeys, buckets]
  );

  useEffect(() => {
    if (!activeSection) {
      setOpenSections({});
      return;
    }
    if (activeSection === "all") {
      const allOpen: Record<string, boolean> = {};
      for (const id of availableSectionIds) {
        allOpen[id] = true;
      }
      setOpenSections(allOpen);
      return;
    }
    const mappedId = URL_KEY_TO_SECTION_ID[activeSection];
    if (mappedId) {
      setOpenSections({ [mappedId]: true });
    }
  }, [activeSection, availableSectionIds]);

  const scopeSignature = `${role}|${token}|${referenceDate}`;

  useEffect(() => {
    const isScopeChange = prevScopeSignatureRef.current !== scopeSignature;
    const isSilentRefresh =
      !isScopeChange && prevRefreshTickRef.current !== refreshTick;

    prevScopeSignatureRef.current = scopeSignature;
    prevRefreshTickRef.current = refreshTick;

    const cycleId = cycleRef.current + 1;
    cycleRef.current = cycleId;
    for (const k of roleSectionKeys) {
      loadingMoreGuardRef.current[k] = false;
    }
    setError(null);

    if (isScopeChange) {
      setLoadingInitial(true);
      setBuckets(createEmptyBuckets());

      void Promise.all(
        roleSectionKeys.map(async (sectionKey) => {
          const res = await api.listDeliveries(token, {
            ...buildSectionQuery(sectionKey, referenceDate),
            page: 1,
            page_size: INBOX_BATCH_SIZE,
          });
          return { sectionKey, res };
        })
      ).then((results) => {
        if (cycleRef.current !== cycleId) {
          return;
        }
        setLoadingInitial(false);
        const nextBuckets = createEmptyBuckets();
        for (const { sectionKey, res } of results) {
          if (!res.ok) {
            setError(res.error);
            continue;
          }
          nextBuckets[sectionKey] = {
            items: res.data.items,
            total: res.data.total,
            nextPage: 2,
            loadingMore: false,
          };
        }
        setBuckets(nextBuckets);
      });
      return;
    }

    if (isSilentRefresh) {
      const snapshot = bucketsRef.current;
      void Promise.all(
        roleSectionKeys.map(async (sectionKey) => {
          const reloadSpecs = planWindowReload(
            snapshot[sectionKey].items.length,
            INBOX_BATCH_SIZE
          );
          const responses = await Promise.all(
            reloadSpecs.map((spec) =>
              api.listDeliveries(token, {
                ...buildSectionQuery(sectionKey, referenceDate),
                page: spec.page,
                page_size: spec.pageSize,
              })
            )
          );
          return { sectionKey, responses };
        })
      ).then((results) => {
        if (cycleRef.current !== cycleId) {
          return;
        }
        setBuckets((prev) => {
          const updated = { ...prev };
          for (const { sectionKey, responses } of results) {
            let combined: DeliveryItem[] = [];
            let latestTotal = prev[sectionKey].total;
            let failed = false;
            for (const res of responses) {
              if (!res.ok) {
                setError(res.error);
                failed = true;
                break;
              }
              latestTotal = res.data.total;
              combined = mergeUniqueById(combined, res.data.items, (d) => d.id);
            }
            if (!failed) {
              const pagesCovered = Math.max(
                1,
                Math.ceil(combined.length / INBOX_BATCH_SIZE)
              );
              updated[sectionKey] = {
                items: combined,
                total: latestTotal,
                nextPage: pagesCovered + 1,
                loadingMore: false,
              };
            }
          }
          return updated;
        });
      });
    }
  }, [scopeSignature, refreshTick, roleSectionKeys, token, referenceDate]);

  const loadMoreSection = useCallback(
    async (sectionKey: SectionKey) => {
      if (loadingMoreGuardRef.current[sectionKey]) {
        return;
      }
      const current = bucketsRef.current[sectionKey];
      if (
        loadingInitial ||
        current.loadingMore ||
        current.items.length >= current.total
      ) {
        return;
      }

      const cycleAtStart = cycleRef.current;
      const pageToFetch = Math.max(
        current.nextPage,
        Math.floor(current.items.length / INBOX_BATCH_SIZE) + 1
      );
      loadingMoreGuardRef.current[sectionKey] = true;

      setBuckets((prev) => ({
        ...prev,
        [sectionKey]: { ...prev[sectionKey], loadingMore: true },
      }));

      const res = await api.listDeliveries(token, {
        ...buildSectionQuery(sectionKey, referenceDate),
        page: pageToFetch,
        page_size: INBOX_BATCH_SIZE,
      });

      loadingMoreGuardRef.current[sectionKey] = false;

      if (cycleRef.current !== cycleAtStart) {
        return;
      }

      if (!res.ok) {
        setError(res.error);
        setBuckets((prev) => ({
          ...prev,
          [sectionKey]: { ...prev[sectionKey], loadingMore: false },
        }));
        return;
      }

      setBuckets((prev) => {
        const existing = prev[sectionKey];
        return {
          ...prev,
          [sectionKey]: {
            items: mergeUniqueById(existing.items, res.data.items, (d) => d.id),
            total: res.data.total,
            nextPage: pageToFetch + 1,
            loadingMore: false,
          },
        };
      });
    },
    [loadingInitial, token, referenceDate]
  );

  useEffect(() => {
    if (!onVisibleIdsChange) {
      return;
    }
    const orderedIds: number[] = [];
    const seen = new Set<number>();
    const pushItems = (list: DeliveryItem[]) => {
      for (const item of list) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          orderedIds.push(item.id);
        }
      }
    };
    for (const key of roleSectionKeys) {
      if (openSections[key]) {
        pushItems(buckets[key].items);
      }
    }
    if (orderedIds.length === 0) {
      for (const key of roleSectionKeys) {
        pushItems(buckets[key].items);
      }
    }
    onVisibleIdsChange(orderedIds);
  }, [roleSectionKeys, openSections, buckets, onVisibleIdsChange]);

  useEffect(() => {
    if (selectedDeliveryId === null) {
      return;
    }
    for (const key of roleSectionKeys) {
      const bucket = buckets[key];
      const idx = bucket.items.findIndex((d) => d.id === selectedDeliveryId);
      if (
        idx >= 0 &&
        idx >= bucket.items.length - 2 &&
        bucket.items.length < bucket.total
      ) {
        void loadMoreSection(key);
        break;
      }
    }
  }, [selectedDeliveryId, roleSectionKeys, buckets, loadMoreSection]);

  const syncSectionUrlFromMap = (nextMap: Record<string, boolean>) => {
    if (!onChangeSection) {
      return;
    }
    const openKeys = availableSectionIds.filter((id) => Boolean(nextMap[id]));
    if (openKeys.length === 0) {
      onChangeSection(null);
      return;
    }
    if (
      availableSectionIds.length > 1 &&
      openKeys.length === availableSectionIds.length
    ) {
      onChangeSection("all");
      return;
    }
    const firstKey = SECTION_ID_TO_URL_KEY[openKeys[0]];
    onChangeSection(firstKey || null);
  };

  const toggleSection = (key: SectionKey) => {
    const nextState = { ...openSections, [key]: !openSections[key] };
    setOpenSections(nextState);
    syncSectionUrlFromMap(nextState);
  };

  const orphanBucket = buckets["analyst-orphans"];
  const planningChangesBucket = buckets["analyst-planning-changes"];
  const productionBucket = buckets["analyst-production"];
  const finalChangesBucket = buckets["analyst-final-changes"];
  const clientPlanningBucket = buckets["client-planning"];
  const clientFinalBucket = buckets["client-final"];

  const handleBulkReassignOrphans = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = Number(bulkAssigneeId);
    if (!parsed || orphanBucket.items.length === 0) {
      return;
    }
    setBulkBusy(true);
    const res = await api.bulkReassignDeliveries(token, {
      delivery_ids: orphanBucket.items.map((item) => item.id),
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
  };

  const stickyInboxTh =
    "sticky top-0 z-10 bg-[#F9FAFB] shadow-[inset_0_-1px_0_#E5E8EC]";

  if (loadingInitial) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((block) => (
          <div
            key={block}
            className="h-16 animate-pulse rounded-[10px] border border-[#E5E8EC] bg-white"
          />
        ))}
      </div>
    );
  }

  if (!isAnalyst) {
    if (availableSectionIds.length === 0) {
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

    const allExpanded = availableSectionIds.every((key) =>
      Boolean(openSections[key])
    );

    return (
      <div className="space-y-3">
        {error && (
          <div className="rounded-[8px] border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between px-0.5 text-xs text-[#687082]">
          <span>
            As validações seguem a ordem do fluxo: primeiro os planejamentos e
            depois os entregáveis finais.
          </span>
          {availableSectionIds.length > 1 && (
            <button
              type="button"
              onClick={() => {
                const nextState: Record<string, boolean> = {};
                for (const key of availableSectionIds) {
                  nextState[key] = !allExpanded;
                }
                setOpenSections(nextState);
                syncSectionUrlFromMap(nextState);
              }}
              className="font-medium text-[#1649FF] hover:underline"
            >
              {allExpanded ? "Recolher todas" : "Expandir todas"}
            </button>
          )}
        </div>

        {clientPlanningBucket.total > 0 && (
          <CollapsibleActionSection
            id="client-planning"
            stepNumber={1}
            title="Planejamentos aguardando validação"
            subtitle="Pautas e escopos iniciais que precisam do seu de acordo para liberar o início da produção."
            count={clientPlanningBucket.total}
            loadedCount={clientPlanningBucket.items.length}
            loadingMore={clientPlanningBucket.loadingMore}
            onLoadMore={loadMoreSection}
            badgeTone="warning"
            icon={<ListChecks className="h-4 w-4 text-[#D97706]" />}
            isOpen={Boolean(openSections["client-planning"])}
            onToggle={() => toggleSection("client-planning")}
          >
            <table className="min-w-full border-collapse text-left">
              <thead>
                <tr className="text-[11px] font-medium text-[#687082]">
                  <th scope="col" className={`w-20 px-4 py-2.5 ${stickyInboxTh}`}>
                    ID
                  </th>
                  <th
                    scope="col"
                    className={`min-w-[240px] px-3 py-2.5 ${stickyInboxTh}`}
                  >
                    Entrega
                  </th>
                  <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                    Tipo
                  </th>
                  <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                    Solicitação
                  </th>
                  <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                    Prazo previsto
                  </th>
                  <th
                    scope="col"
                    className={`px-4 py-2.5 text-right ${stickyInboxTh}`}
                  >
                    Ação
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8EC] text-xs">
                {clientPlanningBucket.items.map((item) => {
                  const isSelected = selectedDeliveryId === item.id;
                  const sla = describeSlaSignal(item);
                  return (
                    <tr
                      key={item.id}
                      onClick={() => onSelectDelivery(item.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-[#EEF2FF]/75"
                          : "bg-white hover:bg-[#F9FAFB]"
                      }`}
                    >
                      <td className="px-4 py-3 font-mono text-xs text-[#687082] tabular-nums">
                        {getDeliveryCode(item.legacy_id, item.id)}
                      </td>
                      <td className="px-3 py-3 font-medium text-[#23292E]">
                        {item.title}
                      </td>
                      <td className="px-3 py-3 text-[#404555]">
                        {DELIVERY_TYPE_LABELS[item.delivery_type]}
                      </td>
                      <td className="px-3 py-3 text-[#687082] tabular-nums">
                        {formatDatePtBr(item.requested_date)}
                      </td>
                      <td className="px-3 py-3 tabular-nums">
                        <span
                          className={
                            sla.tone === "danger"
                              ? "font-medium text-[#DC2626]"
                              : "text-[#404555]"
                          }
                        >
                          {formatDatePtBr(item.due_date)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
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
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CollapsibleActionSection>
        )}

        {clientFinalBucket.total > 0 && (
          <CollapsibleActionSection
            id="client-final"
            stepNumber={2}
            title="Entregas prontas para aprovação final"
            subtitle="Entregáveis concluídos aguardando sua aprovação final ou pedido de ajuste."
            count={clientFinalBucket.total}
            loadedCount={clientFinalBucket.items.length}
            loadingMore={clientFinalBucket.loadingMore}
            onLoadMore={loadMoreSection}
            badgeTone="primary"
            icon={<FileCheck2 className="h-4 w-4 text-[#1649FF]" />}
            isOpen={Boolean(openSections["client-final"])}
            onToggle={() => toggleSection("client-final")}
          >
            <table className="min-w-full border-collapse text-left">
              <thead>
                <tr className="text-[11px] font-medium text-[#687082]">
                  <th scope="col" className={`w-20 px-4 py-2.5 ${stickyInboxTh}`}>
                    ID
                  </th>
                  <th
                    scope="col"
                    className={`min-w-[240px] px-3 py-2.5 ${stickyInboxTh}`}
                  >
                    Entrega
                  </th>
                  <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                    Tipo
                  </th>
                  <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                    Prazo
                  </th>
                  <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                    Entregável
                  </th>
                  <th
                    scope="col"
                    className={`px-4 py-2.5 text-right ${stickyInboxTh}`}
                  >
                    Ação
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E8EC] text-xs">
                {clientFinalBucket.items.map((item) => {
                  const isSelected = selectedDeliveryId === item.id;
                  return (
                    <tr
                      key={item.id}
                      onClick={() => onSelectDelivery(item.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-[#EEF2FF]/75"
                          : "bg-white hover:bg-[#F9FAFB]"
                      }`}
                    >
                      <td className="px-4 py-3 font-mono text-xs text-[#687082] tabular-nums">
                        {getDeliveryCode(item.legacy_id, item.id)}
                      </td>
                      <td className="px-3 py-3 font-medium text-[#23292E]">
                        {item.title}
                      </td>
                      <td className="px-3 py-3 text-[#404555]">
                        {DELIVERY_TYPE_LABELS[item.delivery_type]}
                      </td>
                      <td className="px-3 py-3 text-[#404555] tabular-nums">
                        {formatDatePtBr(item.due_date)}
                      </td>
                      <td className="px-3 py-3">
                        {item.delivery_url ? (
                          <a
                            href={item.delivery_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 font-medium text-[#1649FF] hover:underline"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Abrir arquivo
                          </a>
                        ) : (
                          <span className="text-[#687082]">
                            Referência na entrega
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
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
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CollapsibleActionSection>
        )}
      </div>
    );
  }

  if (availableSectionIds.length === 0) {
    return (
      <div className="rounded-[10px] border border-[#E5E8EC] bg-white px-6 py-16 text-center">
        <CheckCircle2 className="mx-auto h-8 w-8 text-[#059669]" />
        <h2 className="mt-3 font-display text-base font-semibold text-[#23292E]">
          Fila operacional zerada
        </h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-[#687082]">
          Não há demandas sem responsável, ajustes devolvidos ou entregas em
          produção pendentes na data de referência atual.
        </p>
      </div>
    );
  }

  const allAnalystExpanded = availableSectionIds.every((key) =>
    Boolean(openSections[key])
  );

  const overdueInProductionCount = productionBucket.items.filter(
    (item) => item.is_currently_overdue
  ).length;

  return (
    <div className="space-y-3">
      {error && (
        <div className="rounded-[8px] border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {error}
        </div>
      )}

      <div className="flex items-center justify-between px-0.5 text-xs text-[#687082]">
        <span>
          As frentes seguem a sequência operacional da entrega, sem repetir a
          mesma demanda em mais de uma lista.
        </span>
        {availableSectionIds.length > 1 && (
          <button
            type="button"
            onClick={() => {
              const nextState: Record<string, boolean> = {};
              for (const key of availableSectionIds) {
                nextState[key] = !allAnalystExpanded;
              }
              setOpenSections(nextState);
              syncSectionUrlFromMap(nextState);
            }}
            className="font-medium text-[#1649FF] hover:underline"
          >
            {allAnalystExpanded ? "Recolher todas" : "Expandir todas"}
          </button>
        )}
      </div>

      {orphanBucket.total > 0 && (
        <CollapsibleActionSection
          id="analyst-orphans"
          stepNumber={1}
          title="Alocar responsável ativo"
          subtitle="Entregas abertas sem analista alocado ou vinculadas a profissional desligado."
          count={orphanBucket.total}
          loadedCount={orphanBucket.items.length}
          loadingMore={orphanBucket.loadingMore}
          onLoadMore={loadMoreSection}
          badgeTone="danger"
          icon={<UserX className="h-4 w-4 text-[#DC2626]" />}
          isOpen={Boolean(openSections["analyst-orphans"])}
          onToggle={() => toggleSection("analyst-orphans")}
          toolbar={
            <form
              onSubmit={handleBulkReassignOrphans}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <span className="text-xs text-[#404555] tabular-nums">
                Redistribuir as{" "}
                <strong className="font-semibold text-[#23292E]">
                  {orphanBucket.items.length}
                </strong>{" "}
                entregas exibidas
                {orphanBucket.total > orphanBucket.items.length
                  ? ` (de ${orphanBucket.total})`
                  : ""}{" "}
                de uma só vez:
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  required
                  aria-label="Escolher analista para assumir entregas exibidas"
                  value={bulkAssigneeId}
                  onChange={(e) => setBulkAssigneeId(e.target.value)}
                  className="h-8 rounded-[6px] border border-[#E5E8EC] bg-white px-2.5 text-xs text-[#23292E] focus:border-[#1649FF] focus:outline-none"
                >
                  <option value="">Redistribuir exibidas para...</option>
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
                  {bulkBusy
                    ? "Redistribuindo..."
                    : `Redistribuir (${orphanBucket.items.length})`}
                </button>
              </div>
            </form>
          }
        >
          <table className="min-w-full border-collapse text-left">
            <thead>
              <tr className="text-[11px] font-medium text-[#687082]">
                <th scope="col" className={`w-20 px-4 py-2.5 ${stickyInboxTh}`}>
                  ID
                </th>
                <th
                  scope="col"
                  className={`min-w-[230px] px-3 py-2.5 ${stickyInboxTh}`}
                >
                  Entrega
                </th>
                <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                  Cliente
                </th>
                <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                  Etapa atual
                </th>
                <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                  Vínculo atual
                </th>
                <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                  Prazo &amp; SLA
                </th>
                <th
                  scope="col"
                  className={`px-4 py-2.5 text-right ${stickyInboxTh}`}
                >
                  Ação
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8EC] text-xs">
              {orphanBucket.items.map((item) => {
                const sla = describeSlaSignal(item);
                const isSelected = selectedDeliveryId === item.id;
                return (
                  <tr
                    key={item.id}
                    onClick={() => onSelectDelivery(item.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[#EEF2FF]/75"
                        : "bg-white hover:bg-[#F9FAFB]"
                    }`}
                  >
                    <td className="px-4 py-3 font-mono text-xs text-[#687082] tabular-nums">
                      {getDeliveryCode(item.legacy_id, item.id)}
                    </td>
                    <td className="px-3 py-3 font-medium text-[#23292E]">
                      {item.title}
                    </td>
                    <td className="px-3 py-3 text-[#404555]">
                      {item.client_name}
                    </td>
                    <td className="px-3 py-3 text-[#404555]">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT_CLASSES[item.status]}`}
                        />
                        {STATUS_LABELS[item.status]}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-[#DC2626]">
                      {item.assignee_name
                        ? `${item.assignee_name} (inativo)`
                        : "Sem analista"}
                    </td>
                    <td className="px-3 py-3 tabular-nums">
                      <span
                        className={
                          sla.tone === "danger"
                            ? "font-medium text-[#DC2626]"
                            : "text-[#404555]"
                        }
                      >
                        {formatDatePtBr(item.due_date)} · {sla.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectDelivery(item.id);
                        }}
                        className="rounded-[6px] border border-[#E5E8EC] bg-white px-2.5 py-1 text-xs font-medium text-[#23292E] hover:bg-[#F6F8F9]"
                      >
                        Atribuir
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CollapsibleActionSection>
      )}

      {planningChangesBucket.total > 0 && (
        <CollapsibleActionSection
          id="analyst-planning-changes"
          stepNumber={2}
          title="Ajustar planejamentos devolvidos"
          subtitle="Pautas e escopos devolvidos pelo cliente aguardando ajuste e reenvio para liberar a produção."
          count={planningChangesBucket.total}
          loadedCount={planningChangesBucket.items.length}
          loadingMore={planningChangesBucket.loadingMore}
          onLoadMore={loadMoreSection}
          badgeTone="warning"
          icon={<ListChecks className="h-4 w-4 text-[#D97706]" />}
          isOpen={Boolean(openSections["analyst-planning-changes"])}
          onToggle={() => toggleSection("analyst-planning-changes")}
        >
          <table className="min-w-full border-collapse text-left">
            <thead>
              <tr className="text-[11px] font-medium text-[#687082]">
                <th scope="col" className={`w-20 px-4 py-2.5 ${stickyInboxTh}`}>
                  ID
                </th>
                <th
                  scope="col"
                  className={`min-w-[230px] px-3 py-2.5 ${stickyInboxTh}`}
                >
                  Entrega
                </th>
                <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                  Cliente
                </th>
                <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                  Responsável
                </th>
                <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                  Revisões
                </th>
                <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                  Prazo &amp; SLA
                </th>
                <th
                  scope="col"
                  className={`px-4 py-2.5 text-right ${stickyInboxTh}`}
                >
                  Ação
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8EC] text-xs">
              {planningChangesBucket.items.map((item) => {
                const sla = describeSlaSignal(item);
                const isSelected = selectedDeliveryId === item.id;
                return (
                  <tr
                    key={item.id}
                    onClick={() => onSelectDelivery(item.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[#EEF2FF]/75"
                        : "bg-white hover:bg-[#F9FAFB]"
                    }`}
                  >
                    <td className="px-4 py-3 font-mono text-xs text-[#687082] tabular-nums">
                      {getDeliveryCode(item.legacy_id, item.id)}
                    </td>
                    <td className="px-3 py-3 font-medium text-[#23292E]">
                      {item.title}
                    </td>
                    <td className="px-3 py-3 text-[#404555]">
                      {item.client_name}
                    </td>
                    <td className="px-3 py-3 text-[#404555]">
                      {item.assignee_name || "—"}
                    </td>
                    <td className="px-3 py-3 text-[#D97706] tabular-nums">
                      {(item.revision_count ?? 0) > 0
                        ? `${item.revision_count}x`
                        : "1x"}
                    </td>
                    <td className="px-3 py-3 tabular-nums">
                      <span
                        className={
                          sla.tone === "danger"
                            ? "font-medium text-[#DC2626]"
                            : "text-[#404555]"
                        }
                      >
                        {formatDatePtBr(item.due_date)} · {sla.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectDelivery(item.id);
                        }}
                        className="rounded-[6px] border border-[#E5E8EC] bg-white px-2.5 py-1 text-xs font-medium text-[#23292E] hover:bg-[#F6F8F9]"
                      >
                        Reenviar pauta
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CollapsibleActionSection>
      )}

      {productionBucket.total > 0 && (
        <CollapsibleActionSection
          id="analyst-production"
          stepNumber={3}
          title="Produzir e enviar entregas"
          subtitle="Demandas em execução prontas para conclusão e envio ao cliente, ordenadas pelos prazos mais críticos."
          count={productionBucket.total}
          loadedCount={productionBucket.items.length}
          loadingMore={productionBucket.loadingMore}
          onLoadMore={loadMoreSection}
          badgeTone={overdueInProductionCount > 0 ? "danger" : "primary"}
          icon={
            <Send
              className={`h-4 w-4 ${
                overdueInProductionCount > 0
                  ? "text-[#DC2626]"
                  : "text-[#1649FF]"
              }`}
            />
          }
          isOpen={Boolean(openSections["analyst-production"])}
          onToggle={() => toggleSection("analyst-production")}
        >
          <table className="min-w-full border-collapse text-left">
            <thead>
              <tr className="text-[11px] font-medium text-[#687082]">
                <th scope="col" className={`w-20 px-4 py-2.5 ${stickyInboxTh}`}>
                  ID
                </th>
                <th
                  scope="col"
                  className={`min-w-[230px] px-3 py-2.5 ${stickyInboxTh}`}
                >
                  Entrega
                </th>
                <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                  Cliente
                </th>
                <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                  Tipo
                </th>
                <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                  Responsável
                </th>
                <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                  Prazo &amp; SLA
                </th>
                <th
                  scope="col"
                  className={`px-4 py-2.5 text-right ${stickyInboxTh}`}
                >
                  Ação
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8EC] text-xs">
              {productionBucket.items.map((item) => {
                const sla = describeSlaSignal(item);
                const isSelected = selectedDeliveryId === item.id;
                return (
                  <tr
                    key={item.id}
                    onClick={() => onSelectDelivery(item.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[#EEF2FF]/75"
                        : "bg-white hover:bg-[#F9FAFB]"
                    }`}
                  >
                    <td className="px-4 py-3 font-mono text-xs text-[#687082] tabular-nums">
                      {getDeliveryCode(item.legacy_id, item.id)}
                    </td>
                    <td className="px-3 py-3 font-medium text-[#23292E]">
                      {item.title}
                    </td>
                    <td className="px-3 py-3 text-[#404555]">
                      {item.client_name}
                    </td>
                    <td className="px-3 py-3 text-[#404555]">
                      {DELIVERY_TYPE_LABELS[item.delivery_type]}
                    </td>
                    <td className="px-3 py-3 text-[#404555]">
                      {item.assignee_name || "—"}
                    </td>
                    <td className="px-3 py-3 tabular-nums">
                      <span
                        className={
                          sla.tone === "danger"
                            ? "font-medium text-[#DC2626]"
                            : sla.tone === "warning"
                              ? "text-[#D97706]"
                              : "text-[#404555]"
                        }
                      >
                        {formatDatePtBr(item.due_date)} · {sla.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectDelivery(item.id);
                        }}
                        className="pressable rounded-[6px] bg-[#1649FF] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#123CE0]"
                      >
                        Enviar entrega
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CollapsibleActionSection>
      )}

      {finalChangesBucket.total > 0 && (
        <CollapsibleActionSection
          id="analyst-final-changes"
          stepNumber={4}
          title="Revisar entregáveis finais devolvidos"
          subtitle="Entregas finais avaliadas com pedido de ajuste pelo cliente aguardando revisão e novo envio."
          count={finalChangesBucket.total}
          loadedCount={finalChangesBucket.items.length}
          loadingMore={finalChangesBucket.loadingMore}
          onLoadMore={loadMoreSection}
          badgeTone="warning"
          icon={<RefreshCw className="h-4 w-4 text-[#D97706]" />}
          isOpen={Boolean(openSections["analyst-final-changes"])}
          onToggle={() => toggleSection("analyst-final-changes")}
        >
          <table className="min-w-full border-collapse text-left">
            <thead>
              <tr className="text-[11px] font-medium text-[#687082]">
                <th scope="col" className={`w-20 px-4 py-2.5 ${stickyInboxTh}`}>
                  ID
                </th>
                <th
                  scope="col"
                  className={`min-w-[230px] px-3 py-2.5 ${stickyInboxTh}`}
                >
                  Entrega
                </th>
                <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                  Cliente
                </th>
                <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                  Responsável
                </th>
                <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                  Revisões
                </th>
                <th scope="col" className={`px-3 py-2.5 ${stickyInboxTh}`}>
                  Prazo &amp; SLA
                </th>
                <th
                  scope="col"
                  className={`px-4 py-2.5 text-right ${stickyInboxTh}`}
                >
                  Ação
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E8EC] text-xs">
              {finalChangesBucket.items.map((item) => {
                const sla = describeSlaSignal(item);
                const isSelected = selectedDeliveryId === item.id;
                return (
                  <tr
                    key={item.id}
                    onClick={() => onSelectDelivery(item.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[#EEF2FF]/75"
                        : "bg-white hover:bg-[#F9FAFB]"
                    }`}
                  >
                    <td className="px-4 py-3 font-mono text-xs text-[#687082] tabular-nums">
                      {getDeliveryCode(item.legacy_id, item.id)}
                    </td>
                    <td className="px-3 py-3 font-medium text-[#23292E]">
                      {item.title}
                    </td>
                    <td className="px-3 py-3 text-[#404555]">
                      {item.client_name}
                    </td>
                    <td className="px-3 py-3 text-[#404555]">
                      {item.assignee_name || "—"}
                    </td>
                    <td className="px-3 py-3 text-[#D97706] tabular-nums">
                      {(item.revision_count ?? 0) > 0
                        ? `${item.revision_count}x`
                        : "1x"}
                    </td>
                    <td className="px-3 py-3 tabular-nums">
                      <span
                        className={
                          sla.tone === "danger"
                            ? "font-medium text-[#DC2626]"
                            : "text-[#404555]"
                        }
                      >
                        {formatDatePtBr(item.due_date)} · {sla.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectDelivery(item.id);
                        }}
                        className="rounded-[6px] border border-[#E5E8EC] bg-white px-2.5 py-1 text-xs font-medium text-[#23292E] hover:bg-[#F6F8F9]"
                      >
                        Enviar revisão
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CollapsibleActionSection>
      )}
    </div>
  );
}
