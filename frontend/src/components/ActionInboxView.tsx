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
  RotateCcw,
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
  DeliverySortBy,
  InboxSectionKey,
  MetadataResponse,
  SortDirection,
  UserRole,
} from "@/lib/types";
import { useInfiniteScroll } from "@/lib/use-infinite-scroll";
import { splitCsvTokens } from "@/lib/url-state";
import {
  DateFilterBody,
  MultiSelectFilterBody,
  NumberFilterBody,
  OwnerFilterBody,
  TableColumnHeader,
  TextFilterBody,
  type SelectFilterOption,
} from "./TableColumnPopover";

const INBOX_BATCH_SIZE = 25;

interface ActionInboxViewProps {
  role: UserRole;
  currentAssigneeId?: number | null;
  token: string;
  referenceDate: string;
  metadata?: MetadataResponse | null;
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

type InboxColKey =
  | "id"
  | "title"
  | "client"
  | "type"
  | "status"
  | "orphan_bond"
  | "owner"
  | "revisions"
  | "requested_date"
  | "due_date"
  | "deliverable";

interface SectionFilterState {
  sortBy: DeliverySortBy;
  sortDir: SortDirection;
  idSearch: string;
  idMin: string;
  idMax: string;
  titleSearch: string;
  hasDeliveryUrl: "" | "yes" | "no";
  clientCsv: string;
  typeCsv: string;
  statusCsv: string;
  assigneeCsv: string;
  squadCsv: string;
  requestedFrom: string;
  requestedTo: string;
  dueFrom: string;
  dueTo: string;
  overdueOnly: boolean;
  revisionsMin: string;
  revisionsMax: string;
}

const DEFAULT_SECTION_FILTER: SectionFilterState = {
  sortBy: "due_date",
  sortDir: "asc",
  idSearch: "",
  idMin: "",
  idMax: "",
  titleSearch: "",
  hasDeliveryUrl: "",
  clientCsv: "",
  typeCsv: "",
  statusCsv: "",
  assigneeCsv: "",
  squadCsv: "",
  requestedFrom: "",
  requestedTo: "",
  dueFrom: "",
  dueTo: "",
  overdueOnly: false,
  revisionsMin: "",
  revisionsMax: "",
};

function hasActiveSectionFilters(f: SectionFilterState): boolean {
  return Boolean(
    f.idSearch.trim() ||
      f.idMin ||
      f.idMax ||
      f.titleSearch.trim() ||
      f.hasDeliveryUrl ||
      f.clientCsv ||
      f.typeCsv ||
      f.statusCsv ||
      f.assigneeCsv ||
      f.squadCsv ||
      f.requestedFrom ||
      f.requestedTo ||
      f.dueFrom ||
      f.dueTo ||
      f.overdueOnly ||
      f.revisionsMin ||
      f.revisionsMax
  );
}

interface QueueBucket {
  items: DeliveryItem[];
  total: number;
  unfilteredTotal: number;
  nextPage: number;
  loadingInitial: boolean;
  loadingMore: boolean;
}

function createEmptyBuckets(): Record<SectionKey, QueueBucket> {
  const empty: QueueBucket = {
    items: [],
    total: 0,
    unfilteredTotal: 0,
    nextPage: 1,
    loadingInitial: false,
    loadingMore: false,
  };
  return {
    "analyst-orphans": { ...empty },
    "analyst-planning-changes": { ...empty },
    "analyst-production": { ...empty },
    "analyst-final-changes": { ...empty },
    "client-planning": { ...empty },
    "client-final": { ...empty },
  };
}

function createInitialSectionFilters(): Record<SectionKey, SectionFilterState> {
  return {
    "analyst-orphans": { ...DEFAULT_SECTION_FILTER },
    "analyst-planning-changes": { ...DEFAULT_SECTION_FILTER },
    "analyst-production": { ...DEFAULT_SECTION_FILTER },
    "analyst-final-changes": { ...DEFAULT_SECTION_FILTER },
    "client-planning": { ...DEFAULT_SECTION_FILTER },
    "client-final": { ...DEFAULT_SECTION_FILTER },
  };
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

function buildBaseSectionQuery(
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

function buildFilteredSectionQuery(
  sectionKey: SectionKey,
  referenceDate: string,
  filters: SectionFilterState,
  currentAssigneeId: number | null
): Omit<DeliveryListQuery, "page" | "page_size"> {
  const base = buildBaseSectionQuery(sectionKey, referenceDate);
  const resolvedAssignees = splitCsvTokens(filters.assigneeCsv)
    .map((tok) =>
      tok === "me" && currentAssigneeId !== null ? String(currentAssigneeId) : tok
    )
    .filter((tok) => tok !== "me")
    .join(",");

  return {
    ...base,
    sort_by: filters.sortBy,
    sort_dir: filters.sortDir,
    id_search: filters.idSearch.trim() || undefined,
    id_min: filters.idMin ? Number(filters.idMin) : undefined,
    id_max: filters.idMax ? Number(filters.idMax) : undefined,
    title_search: filters.titleSearch.trim() || undefined,
    has_delivery_url:
      filters.hasDeliveryUrl === "yes"
        ? true
        : filters.hasDeliveryUrl === "no"
          ? false
          : undefined,
    client_ids: filters.clientCsv || undefined,
    delivery_type: filters.typeCsv || undefined,
    status: filters.statusCsv || base.status,
    assignee_ids: resolvedAssignees || undefined,
    squad_ids: filters.squadCsv || undefined,
    requested_from: filters.requestedFrom || undefined,
    requested_to: filters.requestedTo || undefined,
    due_from: filters.dueFrom || undefined,
    due_to: filters.dueTo || undefined,
    overdue_only: filters.overdueOnly || undefined,
    revisions_min: filters.revisionsMin
      ? Number(filters.revisionsMin)
      : undefined,
    revisions_max: filters.revisionsMax
      ? Number(filters.revisionsMax)
      : undefined,
  };
}

interface CollapsibleActionSectionProps {
  id: SectionKey;
  title: string;
  subtitle: string;
  count: number;
  unfilteredCount: number;
  loadedCount: number;
  isSectionFiltered: boolean;
  onResetSectionFilters: () => void;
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
  title,
  subtitle,
  count,
  unfilteredCount,
  loadedCount,
  isSectionFiltered,
  onResetSectionFilters,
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
              <h2 className="font-display text-sm font-semibold text-[#23292E]">
                {title}
              </h2>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${badgeClasses}`}
              >
                {isSectionFiltered ? `${count} de ${unfilteredCount}` : count}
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
          {(toolbar || isSectionFiltered) && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E8EC] bg-[#F9FAFB] px-4 py-2.5">
              <div className="min-w-0 flex-1">{toolbar}</div>
              {isSectionFiltered && (
                <button
                  type="button"
                  onClick={onResetSectionFilters}
                  className="inline-flex items-center gap-1 rounded-[6px] border border-[#CDD9FF] bg-[#EEF2FF] px-2.5 py-1 text-xs font-medium text-[#1649FF] hover:bg-[#E0E8FF]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Limpar filtros desta lista</span>
                </button>
              )}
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

interface InboxQueueTableProps {
  columns: InboxColKey[];
  items: DeliveryItem[];
  loading: boolean;
  filters: SectionFilterState;
  onPatchFilters: (patch: Partial<SectionFilterState>) => void;
  onResetFilters: () => void;
  selectedDeliveryId: number | null;
  onSelectDelivery: (id: number) => void;
  metadata: MetadataResponse | null;
  assignees: AssigneeOption[];
  currentAssigneeId: number | null;
  dueLabel?: string;
}

function InboxQueueTable({
  columns,
  items,
  loading,
  filters,
  onPatchFilters,
  onResetFilters,
  selectedDeliveryId,
  onSelectDelivery,
  metadata,
  assignees,
  currentAssigneeId,
  dueLabel = "Prazo & SLA",
}: InboxQueueTableProps) {
  const stickyInboxTh =
    "sticky top-0 z-10 bg-[#F9FAFB] shadow-[inset_0_-1px_0_#E5E8EC]";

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
      (metadata?.delivery_types || [
        { key: "analysis", label_pt: "Análise" },
        { key: "content", label_pt: "Conteúdo" },
        { key: "report", label_pt: "Relatório" },
      ]).map((t) => ({
        value: t.key,
        label: t.label_pt || DELIVERY_TYPE_LABELS[t.key] || t.key,
      })),
    [metadata?.delivery_types]
  );

  const openStatusOptions = useMemo<SelectFilterOption[]>(
    () =>
      (metadata?.statuses || [])
        .filter((s) => !s.is_terminal)
        .map((s) => ({
          value: s.key,
          label: s.label_pt || STATUS_LABELS[s.key] || s.key,
          dotClassName: STATUS_DOT_CLASSES[s.key] || "bg-slate-400",
        })),
    [metadata?.statuses]
  );

  const orphanBondOptions = useMemo<SelectFilterOption[]>(
    () => [
      { value: "none", label: "Sem analista alocado" },
      { value: "inactive", label: "Analista desligado (inativo)" },
    ],
    []
  );

  const activeAssigneesOnly = useMemo(
    () => assignees.filter((a) => a.is_active),
    [assignees]
  );

  const sortFor = (field: DeliverySortBy): SortDirection | null =>
    filters.sortBy === field ? filters.sortDir : null;

  const bindSort = (field: DeliverySortBy) => (dir: SortDirection | null) => {
    if (!dir) {
      onPatchFilters({ sortBy: "due_date", sortDir: "asc" });
      return;
    }
    onPatchFilters({ sortBy: field, sortDir: dir });
  };

  const isFiltered = hasActiveSectionFilters(filters);

  return (
    <table className="min-w-full border-collapse text-left">
      <thead>
        <tr className="text-[11px] font-medium text-[#687082]">
          {columns.map((col, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === columns.length - 1;
            const padClass = isFirst
              ? "w-22 py-2.5 pl-4 pr-3"
              : isLast
                ? "py-2.5 pl-3 pr-4"
                : "px-3 py-2.5";

            if (col === "id") {
              return (
                <th key={col} scope="col" className={`${padClass} ${stickyInboxTh}`}>
                  <TableColumnHeader
                    label="ID"
                    kind="number"
                    width={252}
                    sortDirection={sortFor("id")}
                    onSortChange={bindSort("id")}
                    isFiltered={Boolean(
                      filters.idSearch.trim() || filters.idMin || filters.idMax
                    )}
                    onClearFilter={() =>
                      onPatchFilters({ idSearch: "", idMin: "", idMax: "" })
                    }
                  >
                    <NumberFilterBody
                      exactSearchValue={filters.idSearch}
                      onChangeExactSearch={(idSearch) =>
                        onPatchFilters({ idSearch })
                      }
                      minValue={filters.idMin}
                      maxValue={filters.idMax}
                      onChangeRange={(idMin, idMax) =>
                        onPatchFilters({ idMin, idMax })
                      }
                    />
                  </TableColumnHeader>
                </th>
              );
            }

            if (col === "title") {
              return (
                <th
                  key={col}
                  scope="col"
                  className={`min-w-[230px] ${padClass} ${stickyInboxTh}`}
                >
                  <TableColumnHeader
                    label="Entrega"
                    kind="text"
                    width={272}
                    sortDirection={sortFor("title")}
                    onSortChange={bindSort("title")}
                    isFiltered={Boolean(filters.titleSearch.trim())}
                    onClearFilter={() => onPatchFilters({ titleSearch: "" })}
                  >
                    <TextFilterBody
                      value={filters.titleSearch}
                      onChange={(titleSearch) =>
                        onPatchFilters({ titleSearch })
                      }
                      placeholder="Filtrar título ou subtipo..."
                    />
                  </TableColumnHeader>
                </th>
              );
            }

            if (col === "client") {
              const cnt = splitCsvTokens(filters.clientCsv).length;
              return (
                <th key={col} scope="col" className={`${padClass} ${stickyInboxTh}`}>
                  <TableColumnHeader
                    label="Cliente"
                    kind="category"
                    width={280}
                    sortDirection={sortFor("client")}
                    onSortChange={bindSort("client")}
                    isFiltered={cnt > 0}
                    filterBadgeCount={cnt}
                    onClearFilter={() => onPatchFilters({ clientCsv: "" })}
                  >
                    <MultiSelectFilterBody
                      options={clientOptions}
                      selectedCsv={filters.clientCsv}
                      onChangeCsv={(clientCsv) => onPatchFilters({ clientCsv })}
                      searchPlaceholder="Buscar cliente..."
                    />
                  </TableColumnHeader>
                </th>
              );
            }

            if (col === "type") {
              const cnt = splitCsvTokens(filters.typeCsv).length;
              return (
                <th key={col} scope="col" className={`${padClass} ${stickyInboxTh}`}>
                  <TableColumnHeader
                    label="Tipo"
                    kind="category"
                    width={240}
                    sortDirection={sortFor("type")}
                    onSortChange={bindSort("type")}
                    isFiltered={cnt > 0}
                    filterBadgeCount={cnt}
                    onClearFilter={() => onPatchFilters({ typeCsv: "" })}
                  >
                    <MultiSelectFilterBody
                      options={typeOptions}
                      selectedCsv={filters.typeCsv}
                      onChangeCsv={(typeCsv) => onPatchFilters({ typeCsv })}
                    />
                  </TableColumnHeader>
                </th>
              );
            }

            if (col === "status") {
              const cnt = splitCsvTokens(filters.statusCsv).length;
              return (
                <th key={col} scope="col" className={`${padClass} ${stickyInboxTh}`}>
                  <TableColumnHeader
                    label="Etapa atual"
                    kind="funnel"
                    width={260}
                    sortDirection={sortFor("status")}
                    onSortChange={bindSort("status")}
                    isFiltered={cnt > 0}
                    filterBadgeCount={cnt}
                    onClearFilter={() => onPatchFilters({ statusCsv: "" })}
                  >
                    <MultiSelectFilterBody
                      options={openStatusOptions}
                      selectedCsv={filters.statusCsv}
                      onChangeCsv={(statusCsv) => onPatchFilters({ statusCsv })}
                    />
                  </TableColumnHeader>
                </th>
              );
            }

            if (col === "orphan_bond") {
              const cnt = splitCsvTokens(filters.assigneeCsv).length;
              return (
                <th key={col} scope="col" className={`${padClass} ${stickyInboxTh}`}>
                  <TableColumnHeader
                    label="Vínculo atual"
                    kind="category"
                    width={252}
                    sortDirection={sortFor("owner")}
                    onSortChange={bindSort("owner")}
                    isFiltered={cnt > 0}
                    filterBadgeCount={cnt}
                    onClearFilter={() => onPatchFilters({ assigneeCsv: "" })}
                  >
                    <MultiSelectFilterBody
                      options={orphanBondOptions}
                      selectedCsv={filters.assigneeCsv}
                      onChangeCsv={(assigneeCsv) =>
                        onPatchFilters({ assigneeCsv })
                      }
                    />
                  </TableColumnHeader>
                </th>
              );
            }

            if (col === "owner") {
              const cnt =
                splitCsvTokens(filters.assigneeCsv).length +
                splitCsvTokens(filters.squadCsv).length;
              return (
                <th key={col} scope="col" className={`${padClass} ${stickyInboxTh}`}>
                  <TableColumnHeader
                    label="Responsável"
                    kind="category"
                    width={292}
                    sortDirection={sortFor("owner")}
                    onSortChange={bindSort("owner")}
                    isFiltered={cnt > 0}
                    filterBadgeCount={cnt}
                    onClearFilter={() =>
                      onPatchFilters({ assigneeCsv: "", squadCsv: "" })
                    }
                  >
                    <OwnerFilterBody
                      assignees={activeAssigneesOnly}
                      squads={metadata?.squads || []}
                      currentAssigneeId={currentAssigneeId}
                      assigneeCsv={filters.assigneeCsv}
                      squadCsv={filters.squadCsv}
                      onChangeAssigneeCsv={(assigneeCsv) =>
                        onPatchFilters({ assigneeCsv })
                      }
                      onChangeSquadCsv={(squadCsv) =>
                        onPatchFilters({ squadCsv })
                      }
                    />
                  </TableColumnHeader>
                </th>
              );
            }

            if (col === "revisions") {
              return (
                <th key={col} scope="col" className={`${padClass} ${stickyInboxTh}`}>
                  <TableColumnHeader
                    label="Revisões"
                    kind="number"
                    width={248}
                    sortDirection={sortFor("revisions")}
                    onSortChange={bindSort("revisions")}
                    isFiltered={Boolean(
                      filters.revisionsMin || filters.revisionsMax
                    )}
                    onClearFilter={() =>
                      onPatchFilters({ revisionsMin: "", revisionsMax: "" })
                    }
                  >
                    <NumberFilterBody
                      minValue={filters.revisionsMin}
                      maxValue={filters.revisionsMax}
                      presets={[
                        {
                          key: "two_plus",
                          label: "2+ revisões",
                          active:
                            filters.revisionsMin === "2" &&
                            !filters.revisionsMax,
                          onSelect: () =>
                            onPatchFilters(
                              filters.revisionsMin === "2" &&
                                !filters.revisionsMax
                                ? { revisionsMin: "", revisionsMax: "" }
                                : { revisionsMin: "2", revisionsMax: "" }
                            ),
                        },
                      ]}
                      onChangeRange={(revisionsMin, revisionsMax) =>
                        onPatchFilters({ revisionsMin, revisionsMax })
                      }
                    />
                  </TableColumnHeader>
                </th>
              );
            }

            if (col === "requested_date") {
              return (
                <th key={col} scope="col" className={`${padClass} ${stickyInboxTh}`}>
                  <TableColumnHeader
                    label="Solicitação"
                    kind="date"
                    width={272}
                    sortDirection={sortFor("requested_date")}
                    onSortChange={bindSort("requested_date")}
                    isFiltered={Boolean(
                      filters.requestedFrom || filters.requestedTo
                    )}
                    onClearFilter={() =>
                      onPatchFilters({ requestedFrom: "", requestedTo: "" })
                    }
                  >
                    <DateFilterBody
                      fromDate={filters.requestedFrom}
                      toDate={filters.requestedTo}
                      onChangeRange={(requestedFrom, requestedTo) =>
                        onPatchFilters({ requestedFrom, requestedTo })
                      }
                    />
                  </TableColumnHeader>
                </th>
              );
            }

            if (col === "due_date") {
              return (
                <th
                  key={col}
                  scope="col"
                  className={`${padClass} ${isLast ? "text-right" : ""} ${stickyInboxTh}`}
                >
                  <TableColumnHeader
                    label={dueLabel}
                    kind="date"
                    align={isLast ? "right" : "left"}
                    width={284}
                    sortDirection={sortFor("due_date")}
                    onSortChange={bindSort("due_date")}
                    isFiltered={Boolean(
                      filters.dueFrom || filters.dueTo || filters.overdueOnly
                    )}
                    onClearFilter={() =>
                      onPatchFilters({
                        dueFrom: "",
                        dueTo: "",
                        overdueOnly: false,
                      })
                    }
                  >
                    <DateFilterBody
                      fromDate={filters.dueFrom}
                      toDate={filters.dueTo}
                      presets={[
                        {
                          key: "overdue",
                          label: "Somente em atraso",
                          active: filters.overdueOnly,
                          onSelect: () =>
                            onPatchFilters({
                              overdueOnly: !filters.overdueOnly,
                            }),
                        },
                      ]}
                      onChangeRange={(dueFrom, dueTo) =>
                        onPatchFilters({ dueFrom, dueTo })
                      }
                    />
                  </TableColumnHeader>
                </th>
              );
            }

            return (
              <th
                key={col}
                scope="col"
                className={`${padClass} ${isLast ? "text-right" : ""} ${stickyInboxTh}`}
              >
                <TableColumnHeader
                  label="Entregável"
                  kind="category"
                  align={isLast ? "right" : "left"}
                  width={236}
                  isFiltered={Boolean(filters.hasDeliveryUrl)}
                  onClearFilter={() => onPatchFilters({ hasDeliveryUrl: "" })}
                >
                  <div className="space-y-1">
                    {(
                      [
                        { key: "", label: "Todos os entregáveis" },
                        { key: "yes", label: "Com link externo" },
                        { key: "no", label: "Referência sem link" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.key || "all"}
                        type="button"
                        onClick={() =>
                          onPatchFilters({ hasDeliveryUrl: opt.key })
                        }
                        className={`flex w-full items-center justify-between rounded-[6px] px-2 py-1.5 text-left text-xs ${
                          filters.hasDeliveryUrl === opt.key
                            ? "bg-[#EEF2FF] font-medium text-[#1649FF]"
                            : "text-[#404555] hover:bg-[#F6F8F9]"
                        }`}
                      >
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </TableColumnHeader>
              </th>
            );
          })}
        </tr>
      </thead>

      <tbody
        className={`divide-y divide-[#E5E8EC] text-xs transition-opacity duration-150 ${
          loading ? "opacity-60" : "opacity-100"
        }`}
      >
        {items.length === 0 ? (
          <tr>
            <td colSpan={columns.length} className="px-4 py-10 text-center">
              <p className="font-medium text-[#23292E]">
                Nenhuma entrega corresponde aos filtros desta lista
              </p>
              {isFiltered && (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#1649FF] hover:underline"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Limpar filtros da tabela</span>
                </button>
              )}
            </td>
          </tr>
        ) : (
          items.map((item) => {
            const sla = describeSlaSignal(item);
            const isSelected = selectedDeliveryId === item.id;

            return (
              <tr
                key={item.id}
                tabIndex={0}
                onClick={() => onSelectDelivery(item.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectDelivery(item.id);
                  }
                }}
                className={`cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1649FF]/40 ${
                  isSelected
                    ? "bg-[#EEF2FF]/75"
                    : "bg-white hover:bg-[#F9FAFB]"
                }`}
              >
                {columns.map((col, idx) => {
                  const isFirst = idx === 0;
                  const isLast = idx === columns.length - 1;
                  const cellPad = isFirst
                    ? "py-3 pl-4 pr-3"
                    : isLast
                      ? "py-3 pl-3 pr-4 text-right"
                      : "px-3 py-3";

                  if (col === "id") {
                    return (
                      <td
                        key={col}
                        className={`${cellPad} font-mono text-xs text-[#687082] whitespace-nowrap tabular-nums`}
                      >
                        {getDeliveryCode(item.legacy_id, item.id)}
                      </td>
                    );
                  }

                  if (col === "title") {
                    return (
                      <td
                        key={col}
                        className={`${cellPad} font-medium text-[#23292E]`}
                      >
                        {item.title}
                      </td>
                    );
                  }

                  if (col === "client") {
                    return (
                      <td
                        key={col}
                        className={`${cellPad} whitespace-nowrap text-[#404555]`}
                      >
                        {item.client_name}
                      </td>
                    );
                  }

                  if (col === "type") {
                    return (
                      <td
                        key={col}
                        className={`${cellPad} whitespace-nowrap text-[#404555]`}
                      >
                        {DELIVERY_TYPE_LABELS[item.delivery_type]}
                      </td>
                    );
                  }

                  if (col === "status") {
                    return (
                      <td
                        key={col}
                        className={`${cellPad} whitespace-nowrap text-[#404555]`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT_CLASSES[item.status]}`}
                          />
                          {STATUS_LABELS[item.status]}
                        </span>
                      </td>
                    );
                  }

                  if (col === "orphan_bond") {
                    return (
                      <td
                        key={col}
                        className={`${cellPad} whitespace-nowrap text-[#DC2626]`}
                      >
                        {item.assignee_name
                          ? `${item.assignee_name} (inativo)`
                          : "Sem analista"}
                      </td>
                    );
                  }

                  if (col === "owner") {
                    return (
                      <td
                        key={col}
                        className={`${cellPad} whitespace-nowrap text-[#404555]`}
                      >
                        {item.assignee_name || "—"}
                      </td>
                    );
                  }

                  if (col === "revisions") {
                    return (
                      <td
                        key={col}
                        className={`${cellPad} whitespace-nowrap text-[#D97706] tabular-nums`}
                      >
                        {(item.revision_count ?? 0) > 0
                          ? `${item.revision_count}x`
                          : "1x"}
                      </td>
                    );
                  }

                  if (col === "requested_date") {
                    return (
                      <td
                        key={col}
                        className={`${cellPad} whitespace-nowrap text-[#687082] tabular-nums`}
                      >
                        {formatDatePtBr(item.requested_date)}
                      </td>
                    );
                  }

                  if (col === "due_date") {
                    return (
                      <td
                        key={col}
                        className={`${cellPad} whitespace-nowrap tabular-nums`}
                      >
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
                    );
                  }

                  return (
                    <td key={col} className={`${cellPad} whitespace-nowrap`}>
                      {item.delivery_url ? (
                        <a
                          href={item.delivery_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 font-medium text-[#1649FF] hover:underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Abrir arquivo</span>
                        </a>
                      ) : (
                        <span className="text-[#687082]">
                          Referência na entrega
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  );
}

export function ActionInboxView({
  role,
  currentAssigneeId = null,
  token,
  referenceDate,
  metadata = null,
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
  const [sectionFilters, setSectionFilters] = useState<
    Record<SectionKey, SectionFilterState>
  >(createInitialSectionFilters);

  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const [bulkAssigneeId, setBulkAssigneeId] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  const bucketsRef = useRef(buckets);
  bucketsRef.current = buckets;
  const sectionFiltersRef = useRef(sectionFilters);
  sectionFiltersRef.current = sectionFilters;

  const loadingMoreGuardRef = useRef<Record<SectionKey, boolean>>({
    "analyst-orphans": false,
    "analyst-planning-changes": false,
    "analyst-production": false,
    "analyst-final-changes": false,
    "client-planning": false,
    "client-final": false,
  });
  const sectionCycleRef = useRef<Record<SectionKey, number>>({
    "analyst-orphans": 0,
    "analyst-planning-changes": 0,
    "analyst-production": 0,
    "analyst-final-changes": 0,
    "client-planning": 0,
    "client-final": 0,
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
    () =>
      roleSectionKeys.filter(
        (key) =>
          buckets[key].unfilteredTotal > 0 ||
          hasActiveSectionFilters(sectionFilters[key])
      ),
    [roleSectionKeys, buckets, sectionFilters]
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
      const freshFilters = createInitialSectionFilters();
      setSectionFilters(freshFilters);
      setBuckets(createEmptyBuckets());

      void Promise.all(
        roleSectionKeys.map(async (sectionKey) => {
          const res = await api.listDeliveries(token, {
            ...buildBaseSectionQuery(sectionKey, referenceDate),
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
            unfilteredTotal: res.data.total,
            nextPage: 2,
            loadingInitial: false,
            loadingMore: false,
          };
        }
        setBuckets(nextBuckets);
      });
      return;
    }

    if (isSilentRefresh) {
      const snapshot = bucketsRef.current;
      const currentFilters = sectionFiltersRef.current;
      void Promise.all(
        roleSectionKeys.map(async (sectionKey) => {
          const reloadSpecs = planWindowReload(
            snapshot[sectionKey].items.length,
            INBOX_BATCH_SIZE
          );
          const f = currentFilters[sectionKey];
          const isFiltered = hasActiveSectionFilters(f);
          const query = buildFilteredSectionQuery(
            sectionKey,
            referenceDate,
            f,
            currentAssigneeId
          );
          const [responses, unfilteredRes] = await Promise.all([
            Promise.all(
              reloadSpecs.map((spec) =>
                api.listDeliveries(token, {
                  ...query,
                  page: spec.page,
                  page_size: spec.pageSize,
                })
              )
            ),
            isFiltered
              ? api.listDeliveries(token, {
                  ...buildBaseSectionQuery(sectionKey, referenceDate),
                  page: 1,
                  page_size: 1,
                })
              : Promise.resolve(null),
          ]);
          return { sectionKey, responses, unfilteredRes };
        })
      ).then((results) => {
        if (cycleRef.current !== cycleId) {
          return;
        }
        setBuckets((prev) => {
          const updated = { ...prev };
          for (const { sectionKey, responses, unfilteredRes } of results) {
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
              const nextUnfiltered =
                unfilteredRes && unfilteredRes.ok
                  ? unfilteredRes.data.total
                  : unfilteredRes === null
                    ? latestTotal
                    : prev[sectionKey].unfilteredTotal;
              updated[sectionKey] = {
                items: combined,
                total: latestTotal,
                unfilteredTotal: nextUnfiltered,
                nextPage: pagesCovered + 1,
                loadingInitial: false,
                loadingMore: false,
              };
            }
          }
          return updated;
        });
      });
    }
  }, [
    scopeSignature,
    refreshTick,
    roleSectionKeys,
    token,
    referenceDate,
    currentAssigneeId,
  ]);

  const applySectionFilters = useCallback(
    (sectionKey: SectionKey, nextFilters: SectionFilterState) => {
      setSectionFilters((prev) => ({ ...prev, [sectionKey]: nextFilters }));
      const nextSecCycle = sectionCycleRef.current[sectionKey] + 1;
      sectionCycleRef.current[sectionKey] = nextSecCycle;
      loadingMoreGuardRef.current[sectionKey] = false;

      setBuckets((prev) => ({
        ...prev,
        [sectionKey]: {
          ...prev[sectionKey],
          loadingInitial: true,
          loadingMore: false,
        },
      }));

      const query = buildFilteredSectionQuery(
        sectionKey,
        referenceDate,
        nextFilters,
        currentAssigneeId
      );

      void api
        .listDeliveries(token, {
          ...query,
          page: 1,
          page_size: INBOX_BATCH_SIZE,
        })
        .then((res) => {
          if (sectionCycleRef.current[sectionKey] !== nextSecCycle) {
            return;
          }
          if (!res.ok) {
            setError(res.error);
            setBuckets((prev) => ({
              ...prev,
              [sectionKey]: { ...prev[sectionKey], loadingInitial: false },
            }));
            return;
          }
          setBuckets((prev) => ({
            ...prev,
            [sectionKey]: {
              items: res.data.items,
              total: res.data.total,
              unfilteredTotal: hasActiveSectionFilters(nextFilters)
                ? prev[sectionKey].unfilteredTotal
                : res.data.total,
              nextPage: 2,
              loadingInitial: false,
              loadingMore: false,
            },
          }));
        });
    },
    [referenceDate, currentAssigneeId, token]
  );

  const patchSection = useCallback(
    (sectionKey: SectionKey, patch: Partial<SectionFilterState>) => {
      const merged = {
        ...sectionFiltersRef.current[sectionKey],
        ...patch,
      };
      applySectionFilters(sectionKey, merged);
    },
    [applySectionFilters]
  );

  const resetSection = useCallback(
    (sectionKey: SectionKey) => {
      applySectionFilters(sectionKey, { ...DEFAULT_SECTION_FILTER });
    },
    [applySectionFilters]
  );

  const loadMoreSection = useCallback(
    async (sectionKey: SectionKey) => {
      if (loadingMoreGuardRef.current[sectionKey]) {
        return;
      }
      const current = bucketsRef.current[sectionKey];
      if (
        loadingInitial ||
        current.loadingInitial ||
        current.loadingMore ||
        current.items.length >= current.total
      ) {
        return;
      }

      const cycleAtStart = cycleRef.current;
      const secCycleAtStart = sectionCycleRef.current[sectionKey];
      const pageToFetch = Math.max(
        current.nextPage,
        Math.floor(current.items.length / INBOX_BATCH_SIZE) + 1
      );
      loadingMoreGuardRef.current[sectionKey] = true;

      setBuckets((prev) => ({
        ...prev,
        [sectionKey]: { ...prev[sectionKey], loadingMore: true },
      }));

      const query = buildFilteredSectionQuery(
        sectionKey,
        referenceDate,
        sectionFiltersRef.current[sectionKey],
        currentAssigneeId
      );

      const res = await api.listDeliveries(token, {
        ...query,
        page: pageToFetch,
        page_size: INBOX_BATCH_SIZE,
      });

      loadingMoreGuardRef.current[sectionKey] = false;

      if (
        cycleRef.current !== cycleAtStart ||
        sectionCycleRef.current[sectionKey] !== secCycleAtStart
      ) {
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
            ...existing,
            items: mergeUniqueById(existing.items, res.data.items, (d) => d.id),
            total: res.data.total,
            nextPage: pageToFetch + 1,
            loadingMore: false,
          },
        };
      });
    },
    [loadingInitial, token, referenceDate, currentAssigneeId]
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
            Clique em qualquer entrega para abrir e registrar sua validação.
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

        {availableSectionIds.includes("client-planning") && (
          <CollapsibleActionSection
            id="client-planning"
            title="Planejamentos aguardando validação"
            subtitle="Pautas e escopos iniciais que precisam do seu de acordo para liberar o início da produção."
            count={clientPlanningBucket.total}
            unfilteredCount={clientPlanningBucket.unfilteredTotal}
            loadedCount={clientPlanningBucket.items.length}
            isSectionFiltered={hasActiveSectionFilters(
              sectionFilters["client-planning"]
            )}
            onResetSectionFilters={() => resetSection("client-planning")}
            loadingMore={clientPlanningBucket.loadingMore}
            onLoadMore={loadMoreSection}
            badgeTone="warning"
            icon={<ListChecks className="h-4 w-4 text-[#D97706]" />}
            isOpen={Boolean(openSections["client-planning"])}
            onToggle={() => toggleSection("client-planning")}
          >
            <InboxQueueTable
              columns={["id", "title", "type", "requested_date", "due_date"]}
              dueLabel="Prazo previsto"
              items={clientPlanningBucket.items}
              loading={clientPlanningBucket.loadingInitial}
              filters={sectionFilters["client-planning"]}
              onPatchFilters={(p) => patchSection("client-planning", p)}
              onResetFilters={() => resetSection("client-planning")}
              selectedDeliveryId={selectedDeliveryId}
              onSelectDelivery={onSelectDelivery}
              metadata={metadata}
              assignees={assignees}
              currentAssigneeId={currentAssigneeId}
            />
          </CollapsibleActionSection>
        )}

        {availableSectionIds.includes("client-final") && (
          <CollapsibleActionSection
            id="client-final"
            title="Entregas prontas para aprovação final"
            subtitle="Entregáveis concluídos aguardando sua aprovação final ou pedido de ajuste."
            count={clientFinalBucket.total}
            unfilteredCount={clientFinalBucket.unfilteredTotal}
            loadedCount={clientFinalBucket.items.length}
            isSectionFiltered={hasActiveSectionFilters(
              sectionFilters["client-final"]
            )}
            onResetSectionFilters={() => resetSection("client-final")}
            loadingMore={clientFinalBucket.loadingMore}
            onLoadMore={loadMoreSection}
            badgeTone="primary"
            icon={<FileCheck2 className="h-4 w-4 text-[#1649FF]" />}
            isOpen={Boolean(openSections["client-final"])}
            onToggle={() => toggleSection("client-final")}
          >
            <InboxQueueTable
              columns={["id", "title", "type", "due_date", "deliverable"]}
              dueLabel="Prazo"
              items={clientFinalBucket.items}
              loading={clientFinalBucket.loadingInitial}
              filters={sectionFilters["client-final"]}
              onPatchFilters={(p) => patchSection("client-final", p)}
              onResetFilters={() => resetSection("client-final")}
              selectedDeliveryId={selectedDeliveryId}
              onSelectDelivery={onSelectDelivery}
              metadata={metadata}
              assignees={assignees}
              currentAssigneeId={currentAssigneeId}
            />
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
          As frentes seguem a sequência operacional da entrega. Clique em uma
          linha para abrir ou nos cabeçalhos para filtrar e ordenar.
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

      {availableSectionIds.includes("analyst-orphans") && (
        <CollapsibleActionSection
          id="analyst-orphans"
          title="Alocar responsável ativo"
          subtitle="Entregas abertas sem analista alocado ou vinculadas a profissional desligado."
          count={orphanBucket.total}
          unfilteredCount={orphanBucket.unfilteredTotal}
          loadedCount={orphanBucket.items.length}
          isSectionFiltered={hasActiveSectionFilters(
            sectionFilters["analyst-orphans"]
          )}
          onResetSectionFilters={() => resetSection("analyst-orphans")}
          loadingMore={orphanBucket.loadingMore}
          onLoadMore={loadMoreSection}
          badgeTone="danger"
          icon={<UserX className="h-4 w-4 text-[#DC2626]" />}
          isOpen={Boolean(openSections["analyst-orphans"])}
          onToggle={() => toggleSection("analyst-orphans")}
          toolbar={
            orphanBucket.items.length > 0 ? (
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
            ) : undefined
          }
        >
          <InboxQueueTable
            columns={[
              "id",
              "title",
              "client",
              "status",
              "orphan_bond",
              "due_date",
            ]}
            items={orphanBucket.items}
            loading={orphanBucket.loadingInitial}
            filters={sectionFilters["analyst-orphans"]}
            onPatchFilters={(p) => patchSection("analyst-orphans", p)}
            onResetFilters={() => resetSection("analyst-orphans")}
            selectedDeliveryId={selectedDeliveryId}
            onSelectDelivery={onSelectDelivery}
            metadata={metadata}
            assignees={assignees}
            currentAssigneeId={currentAssigneeId}
          />
        </CollapsibleActionSection>
      )}

      {availableSectionIds.includes("analyst-planning-changes") && (
        <CollapsibleActionSection
          id="analyst-planning-changes"
          title="Ajustar planejamentos devolvidos"
          subtitle="Pautas e escopos devolvidos pelo cliente aguardando ajuste e reenvio para liberar a produção."
          count={planningChangesBucket.total}
          unfilteredCount={planningChangesBucket.unfilteredTotal}
          loadedCount={planningChangesBucket.items.length}
          isSectionFiltered={hasActiveSectionFilters(
            sectionFilters["analyst-planning-changes"]
          )}
          onResetSectionFilters={() => resetSection("analyst-planning-changes")}
          loadingMore={planningChangesBucket.loadingMore}
          onLoadMore={loadMoreSection}
          badgeTone="warning"
          icon={<ListChecks className="h-4 w-4 text-[#D97706]" />}
          isOpen={Boolean(openSections["analyst-planning-changes"])}
          onToggle={() => toggleSection("analyst-planning-changes")}
        >
          <InboxQueueTable
            columns={["id", "title", "client", "owner", "revisions", "due_date"]}
            items={planningChangesBucket.items}
            loading={planningChangesBucket.loadingInitial}
            filters={sectionFilters["analyst-planning-changes"]}
            onPatchFilters={(p) => patchSection("analyst-planning-changes", p)}
            onResetFilters={() => resetSection("analyst-planning-changes")}
            selectedDeliveryId={selectedDeliveryId}
            onSelectDelivery={onSelectDelivery}
            metadata={metadata}
            assignees={assignees}
            currentAssigneeId={currentAssigneeId}
          />
        </CollapsibleActionSection>
      )}

      {availableSectionIds.includes("analyst-production") && (
        <CollapsibleActionSection
          id="analyst-production"
          title="Produzir e enviar entregas"
          subtitle="Demandas em execução prontas para conclusão e envio ao cliente, ordenadas pelos prazos mais críticos."
          count={productionBucket.total}
          unfilteredCount={productionBucket.unfilteredTotal}
          loadedCount={productionBucket.items.length}
          isSectionFiltered={hasActiveSectionFilters(
            sectionFilters["analyst-production"]
          )}
          onResetSectionFilters={() => resetSection("analyst-production")}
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
          <InboxQueueTable
            columns={["id", "title", "client", "type", "owner", "due_date"]}
            items={productionBucket.items}
            loading={productionBucket.loadingInitial}
            filters={sectionFilters["analyst-production"]}
            onPatchFilters={(p) => patchSection("analyst-production", p)}
            onResetFilters={() => resetSection("analyst-production")}
            selectedDeliveryId={selectedDeliveryId}
            onSelectDelivery={onSelectDelivery}
            metadata={metadata}
            assignees={assignees}
            currentAssigneeId={currentAssigneeId}
          />
        </CollapsibleActionSection>
      )}

      {availableSectionIds.includes("analyst-final-changes") && (
        <CollapsibleActionSection
          id="analyst-final-changes"
          title="Revisar entregáveis finais devolvidos"
          subtitle="Entregas finais avaliadas com pedido de ajuste pelo cliente aguardando revisão e novo envio."
          count={finalChangesBucket.total}
          unfilteredCount={finalChangesBucket.unfilteredTotal}
          loadedCount={finalChangesBucket.items.length}
          isSectionFiltered={hasActiveSectionFilters(
            sectionFilters["analyst-final-changes"]
          )}
          onResetSectionFilters={() => resetSection("analyst-final-changes")}
          loadingMore={finalChangesBucket.loadingMore}
          onLoadMore={loadMoreSection}
          badgeTone="warning"
          icon={<RefreshCw className="h-4 w-4 text-[#D97706]" />}
          isOpen={Boolean(openSections["analyst-final-changes"])}
          onToggle={() => toggleSection("analyst-final-changes")}
        >
          <InboxQueueTable
            columns={["id", "title", "client", "owner", "revisions", "due_date"]}
            items={finalChangesBucket.items}
            loading={finalChangesBucket.loadingInitial}
            filters={sectionFilters["analyst-final-changes"]}
            onPatchFilters={(p) => patchSection("analyst-final-changes", p)}
            onResetFilters={() => resetSection("analyst-final-changes")}
            selectedDeliveryId={selectedDeliveryId}
            onSelectDelivery={onSelectDelivery}
            metadata={metadata}
            assignees={assignees}
            currentAssigneeId={currentAssigneeId}
          />
        </CollapsibleActionSection>
      )}
    </div>
  );
}
