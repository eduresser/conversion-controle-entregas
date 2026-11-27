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
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ListFilter,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import type { AssigneeOption, SortDirection, SquadOption } from "@/lib/types";
import { joinCsvTokens, splitCsvTokens, toggleCsvToken } from "@/lib/url-state";

export type ColumnDataKind = "text" | "category" | "funnel" | "date" | "number";

export interface SelectFilterOption {
  value: string;
  label: string;
  sublabel?: string;
  dotClassName?: string;
}

export interface QuickPresetOption {
  key: string;
  label: string;
  active: boolean;
  onSelect: () => void;
}

interface FloatingAnchorState {
  top: number;
  left: number;
  origin: string;
  maxHeight: number;
}

function computePopoverPosition(
  triggerRect: DOMRect,
  popoverWidth: number,
  preferAlign: "left" | "right"
): FloatingAnchorState {
  const margin = 12;
  const gap = 6;
  const viewportW = window.innerWidth;
  const viewportH = window.innerHeight;

  let left =
    preferAlign === "right"
      ? triggerRect.right - popoverWidth
      : triggerRect.left;
  let horizontalOrigin: "left" | "right" = preferAlign;

  if (left + popoverWidth > viewportW - margin) {
    left = Math.max(margin, viewportW - popoverWidth - margin);
    horizontalOrigin = "right";
  }
  if (left < margin) {
    left = margin;
    horizontalOrigin = "left";
  }

  const spaceBelow = viewportH - triggerRect.bottom - gap - margin;
  const spaceAbove = triggerRect.top - gap - margin;
  const openUpward = spaceBelow < 250 && spaceAbove > spaceBelow;

  if (openUpward) {
    const maxHeight = Math.max(180, Math.min(440, spaceAbove));
    return {
      top: Math.max(margin, triggerRect.top - gap - maxHeight),
      left,
      origin: `bottom ${horizontalOrigin}`,
      maxHeight,
    };
  }

  return {
    top: triggerRect.bottom + gap,
    left,
    origin: `top ${horizontalOrigin}`,
    maxHeight: Math.max(200, Math.min(460, spaceBelow)),
  };
}

function getSortLabels(kind: ColumnDataKind): { asc: string; desc: string } {
  switch (kind) {
    case "date":
      return {
        asc: "Mais antigos primeiro",
        desc: "Mais recentes primeiro",
      };
    case "number":
      return {
        asc: "Menor para o maior",
        desc: "Maior para o menor",
      };
    case "funnel":
      return {
        asc: "Ordem da jornada",
        desc: "Ordem inversa",
      };
    default:
      return {
        asc: "Ordenar de A a Z",
        desc: "Ordenar de Z a A",
      };
  }
}

interface TableColumnHeaderProps {
  label: string;
  kind?: ColumnDataKind;
  align?: "left" | "right";
  width?: number;
  sortDirection?: SortDirection | null;
  onSortChange?: (direction: SortDirection | null) => void;
  isFiltered?: boolean;
  filterBadgeCount?: number;
  onClearFilter?: () => void;
  children?: React.ReactNode;
}

export function TableColumnHeader({
  label,
  kind = "text",
  align = "left",
  width = 276,
  sortDirection = null,
  onSortChange,
  isFiltered = false,
  filterBadgeCount = 0,
  onClearFilter,
  children,
}: TableColumnHeaderProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [anchor, setAnchor] = useState<FloatingAnchorState | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dialogId = useId();

  useEffect(() => {
    setMounted(true);
  }, []);

  const syncPosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    setAnchor(computePopoverPosition(rect, width, align));
  }, [width, align]);

  useLayoutEffect(() => {
    if (!open) return;
    syncPosition();
  }, [open, syncPosition]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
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

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleViewportUpdate = () => {
      syncPosition();
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleViewportUpdate, true);
    window.addEventListener("resize", handleViewportUpdate);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleViewportUpdate, true);
      window.removeEventListener("resize", handleViewportUpdate);
    };
  }, [open, syncPosition]);

  const sortLabels = getSortLabels(kind);
  const hasSortControls = Boolean(onSortChange);
  const hasFilterControls = Boolean(children);

  if (!hasSortControls && !hasFilterControls) {
    return (
      <span
        className={`inline-flex items-center text-[11px] font-medium text-[#687082] ${
          align === "right" ? "justify-end" : ""
        }`}
      >
        {label}
      </span>
    );
  }

  const activeHighlight = open || isFiltered;

  return (
    <div
      className={`inline-flex max-w-full ${
        align === "right" ? "w-full justify-end" : "items-center"
      }`}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        aria-haspopup="dialog"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => {
            const next = !prev;
            if (next && triggerRef.current) {
              setAnchor(
                computePopoverPosition(
                  triggerRef.current.getBoundingClientRect(),
                  width,
                  align
                )
              );
            }
            return next;
          });
        }}
        className={`pressable group inline-flex items-center gap-1 rounded-[6px] px-1.5 py-1 -mx-1.5 text-[11px] font-medium transition-colors ${
          activeHighlight
            ? "bg-[#EEF2FF] text-[#1649FF] ring-1 ring-inset ring-[#CDD9FF]"
            : sortDirection
              ? "text-[#23292E] hover:bg-[#EEF2FF]/60"
              : "text-[#687082] hover:bg-[#EEF2FF]/60 hover:text-[#23292E]"
        }`}
      >
        <span className="truncate">{label}</span>

        {sortDirection === "asc" && (
          <ArrowUp className="h-3 w-3 shrink-0 text-[#1649FF]" />
        )}
        {sortDirection === "desc" && (
          <ArrowDown className="h-3 w-3 shrink-0 text-[#1649FF]" />
        )}

        {isFiltered ? (
          <span className="inline-flex items-center gap-0.5 text-[#1649FF]">
            <ListFilter className="h-3 w-3 shrink-0" />
            {filterBadgeCount > 1 && (
              <span className="text-[10px] font-semibold tabular-nums">
                {filterBadgeCount}
              </span>
            )}
          </span>
        ) : (
          <ChevronDown
            className={`h-3 w-3 shrink-0 transition-transform duration-150 ${
              open
                ? "rotate-180 text-[#1649FF]"
                : "text-[#8B93A4] opacity-55 group-hover:opacity-100"
            }`}
          />
        )}
      </button>

      {mounted &&
        open &&
        anchor &&
        createPortal(
          <div
            ref={panelRef}
            id={dialogId}
            role="dialog"
            aria-label={`Opções da coluna ${label}`}
            onClick={(e) => e.stopPropagation()}
            style={
              {
                position: "fixed",
                top: `${anchor.top}px`,
                left: `${anchor.left}px`,
                width: `${width}px`,
                maxHeight: `${anchor.maxHeight}px`,
                "--popover-origin": anchor.origin,
              } as React.CSSProperties
            }
            className="column-popover z-50 flex flex-col overflow-hidden rounded-[10px] border border-[#E5E8EC] bg-white text-left text-xs text-[#404555] shadow-[0_14px_36px_rgba(14,14,16,0.14),0_2px_6px_rgba(14,14,16,0.06)]"
          >
            <div className="flex items-center justify-between border-b border-[#E5E8EC] bg-[#F9FAFB] px-3 py-2">
              <span className="font-display text-xs font-semibold text-[#23292E]">
                {label}
              </span>
              <div className="flex items-center gap-1.5">
                {(isFiltered || sortDirection) && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearFilter?.();
                      onSortChange?.(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[11px] font-medium text-[#1649FF] hover:bg-[#EEF2FF]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Resetar</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Fechar menu da coluna"
                  className="rounded-[5px] p-0.5 text-[#8B93A4] hover:bg-[#E5E8EC]/60 hover:text-[#23292E]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-2.5">
              {hasSortControls && onSortChange && (
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() =>
                      onSortChange(sortDirection === "asc" ? null : "asc")
                    }
                    className={`flex w-full items-center justify-between rounded-[6px] px-2 py-1.5 text-left text-xs transition-colors ${
                      sortDirection === "asc"
                        ? "bg-[#EEF2FF] font-medium text-[#1649FF]"
                        : "text-[#23292E] hover:bg-[#F6F8F9]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <ArrowUp className="h-3.5 w-3.5 shrink-0" />
                      <span>{sortLabels.asc}</span>
                    </span>
                    {sortDirection === "asc" && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-[#1649FF]" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onSortChange(sortDirection === "desc" ? null : "desc")
                    }
                    className={`flex w-full items-center justify-between rounded-[6px] px-2 py-1.5 text-left text-xs transition-colors ${
                      sortDirection === "desc"
                        ? "bg-[#EEF2FF] font-medium text-[#1649FF]"
                        : "text-[#23292E] hover:bg-[#F6F8F9]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <ArrowDown className="h-3.5 w-3.5 shrink-0" />
                      <span>{sortLabels.desc}</span>
                    </span>
                    {sortDirection === "desc" && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-[#1649FF]" />
                    )}
                  </button>
                </div>
              )}

              {hasSortControls && hasFilterControls && (
                <div className="border-t border-[#E5E8EC]" />
              )}

              {children}
            </div>

            {isFiltered && onClearFilter && (
              <div className="border-t border-[#E5E8EC] bg-[#F9FAFB] px-2.5 py-2">
                <button
                  type="button"
                  onClick={onClearFilter}
                  className="pressable flex w-full items-center justify-center gap-1.5 rounded-[6px] border border-[#E5E8EC] bg-white py-1.5 text-xs font-medium text-[#23292E] hover:bg-[#F6F8F9]"
                >
                  <RotateCcw className="h-3 w-3 text-[#687082]" />
                  <span>Limpar filtro desta coluna</span>
                </button>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}

interface MultiSelectFilterBodyProps {
  options: SelectFilterOption[];
  selectedCsv: string;
  onChangeCsv: (nextCsv: string) => void;
  searchPlaceholder?: string;
  emptyText?: string;
}

export function MultiSelectFilterBody({
  options,
  selectedCsv,
  onChangeCsv,
  searchPlaceholder = "Buscar opção...",
  emptyText = "Nenhuma opção encontrada.",
}: MultiSelectFilterBodyProps) {
  const [query, setQuery] = useState("");
  const [optimisticCsv, setOptimisticCsv] = useState(selectedCsv);

  useEffect(() => {
    setOptimisticCsv(selectedCsv);
  }, [selectedCsv]);

  const applyNextCsv = useCallback(
    (nextCsv: string) => {
      setOptimisticCsv(nextCsv);
      onChangeCsv(nextCsv);
    },
    [onChangeCsv]
  );

  const selectedList = useMemo(
    () => splitCsvTokens(optimisticCsv),
    [optimisticCsv]
  );
  const selectedSet = useMemo(() => new Set(selectedList), [selectedList]);

  const filteredOptions = useMemo(() => {
    const clean = query.trim().toLowerCase();
    if (!clean) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(clean) ||
        (opt.sublabel && opt.sublabel.toLowerCase().includes(clean))
    );
  }, [options, query]);

  const allSelected =
    options.length > 0 && selectedList.length === options.length;

  return (
    <div className="space-y-2">
      {options.length > 5 && (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8B93A4]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="h-8 w-full rounded-[6px] border border-[#E5E8EC] bg-white pr-2.5 pl-8 text-xs text-[#23292E] placeholder:text-[#8B93A4] focus:border-[#1649FF] focus:outline-none"
          />
        </div>
      )}

      <div className="flex items-center justify-between px-1 text-[11px] text-[#687082]">
        <span className="tabular-nums">
          {selectedList.length === 0
            ? "Exibindo todos"
            : `${selectedList.length} selecionado(s)`}
        </span>
        {selectedList.length > 0 ? (
          <button
            type="button"
            onClick={() => applyNextCsv("")}
            className="font-medium text-[#1649FF] hover:underline"
          >
            Mostrar todos
          </button>
        ) : (
          options.length > 1 && (
            <button
              type="button"
              onClick={() =>
                applyNextCsv(
                  allSelected ? "" : joinCsvTokens(options.map((o) => o.value))
                )
              }
              className="font-medium text-[#687082] hover:text-[#1649FF]"
            >
              Marcar todos
            </button>
          )
        )}
      </div>

      <div className="max-h-48 space-y-0.5 overflow-y-auto pr-0.5">
        {filteredOptions.length === 0 ? (
          <p className="py-4 text-center text-[11px] text-[#8B93A4]">
            {emptyText}
          </p>
        ) : (
          filteredOptions.map((opt) => {
            const checked = selectedSet.has(opt.value);
            return (
              <label
                key={opt.value}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-[6px] px-2 py-1.5 text-xs transition-colors select-none ${
                  checked
                    ? "bg-[#EEF2FF]/70 font-medium text-[#23292E]"
                    : "text-[#404555] hover:bg-[#F6F8F9]"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      applyNextCsv(toggleCsvToken(optimisticCsv, opt.value))
                    }
                    className="h-3.5 w-3.5 shrink-0 rounded border-slate-300 accent-[#1649FF]"
                  />
                  {opt.dotClassName && (
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${opt.dotClassName}`}
                    />
                  )}
                  <span className="truncate">{opt.label}</span>
                </span>
                {opt.sublabel && (
                  <span className="shrink-0 text-[11px] text-[#8B93A4]">
                    {opt.sublabel}
                  </span>
                )}
              </label>
            );
          })
        )}
      </div>
    </div>
  );
}

interface OwnerFilterBodyProps {
  assignees: AssigneeOption[];
  squads?: SquadOption[];
  currentAssigneeId?: number | null;
  assigneeCsv: string;
  squadCsv?: string;
  onChangeAssigneeCsv: (next: string) => void;
  onChangeSquadCsv?: (next: string) => void;
}

export function OwnerFilterBody({
  assignees,
  squads = [],
  currentAssigneeId = null,
  assigneeCsv,
  squadCsv = "",
  onChangeAssigneeCsv,
  onChangeSquadCsv,
}: OwnerFilterBodyProps) {
  const assigneeOptions = useMemo<SelectFilterOption[]>(() => {
    const special: SelectFilterOption[] = [];
    if (currentAssigneeId !== null) {
      special.push({
        value: "me",
        label: "Minhas entregas",
        sublabel: "Você",
      });
    }
    special.push(
      { value: "none", label: "Sem responsável", sublabel: "Alocação" },
      { value: "inactive", label: "Responsável inativo", sublabel: "Desligado" }
    );
    const people: SelectFilterOption[] = assignees.map((a) => ({
      value: String(a.id),
      label: a.name,
      sublabel: !a.is_active
        ? "Inativo"
        : a.squad_name
          ? a.squad_name.replace("Squad ", "")
          : undefined,
    }));
    return [...special, ...people];
  }, [assignees, currentAssigneeId]);

  const squadTokens = useMemo(() => splitCsvTokens(squadCsv), [squadCsv]);

  return (
    <div className="space-y-3">
      {onChangeSquadCsv && squads.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-0.5 text-[11px] font-medium text-[#687082]">
            <span>Squad</span>
            {squadTokens.length > 0 && (
              <button
                type="button"
                onClick={() => onChangeSquadCsv("")}
                className="text-[#1649FF] hover:underline"
              >
                Todas
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            {[
              ...squads.map((sq) => ({
                value: String(sq.id),
                label: sq.name.replace("Squad ", ""),
              })),
              { value: "none", label: "Sem squad" },
            ].map((sq) => {
              const active = squadTokens.includes(sq.value);
              return (
                <button
                  key={sq.value}
                  type="button"
                  onClick={() =>
                    onChangeSquadCsv(toggleCsvToken(squadCsv, sq.value))
                  }
                  className={`rounded-[6px] border px-2 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? "border-[#1649FF] bg-[#EEF2FF] text-[#1649FF]"
                      : "border-[#E5E8EC] bg-white text-[#404555] hover:bg-[#F6F8F9]"
                  }`}
                >
                  {sq.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="space-y-1">
        <p className="px-0.5 text-[11px] font-medium text-[#687082]">
          Analista responsável
        </p>
        <MultiSelectFilterBody
          options={assigneeOptions}
          selectedCsv={assigneeCsv}
          onChangeCsv={onChangeAssigneeCsv}
          searchPlaceholder="Buscar analista..."
        />
      </div>
    </div>
  );
}

interface TextFilterBodyProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  linkFilterValue?: "" | "yes" | "no";
  onChangeLinkFilter?: (next: "" | "yes" | "no") => void;
}

export function TextFilterBody({
  value,
  onChange,
  placeholder = "Contém texto...",
  linkFilterValue,
  onChangeLinkFilter,
}: TextFilterBodyProps) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  useEffect(() => {
    if (draft === value) return;
    const timer = window.setTimeout(() => {
      onChange(draft);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [draft, value, onChange]);

  return (
    <div className="space-y-2.5">
      <div className="space-y-1">
        <label className="block px-0.5 text-[11px] font-medium text-[#687082]">
          Filtrar por texto
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8B93A4]" />
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={placeholder}
            className="h-8 w-full rounded-[6px] border border-[#E5E8EC] bg-white pr-7 pl-8 text-xs text-[#23292E] placeholder:text-[#8B93A4] focus:border-[#1649FF] focus:outline-none"
          />
          {draft && (
            <button
              type="button"
              onClick={() => {
                setDraft("");
                onChange("");
              }}
              aria-label="Limpar texto"
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[#8B93A4] hover:text-[#23292E]"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {onChangeLinkFilter && linkFilterValue !== undefined && (
        <div className="space-y-1">
          <span className="block px-0.5 text-[11px] font-medium text-[#687082]">
            Link do entregável
          </span>
          <div className="grid grid-cols-3 gap-1 rounded-[6px] border border-[#E5E8EC] bg-[#F9FAFB] p-0.5">
            {(
              [
                { key: "", label: "Todos" },
                { key: "yes", label: "Com link" },
                { key: "no", label: "Sem link" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key || "all"}
                type="button"
                onClick={() => onChangeLinkFilter(opt.key)}
                className={`rounded-[5px] py-1 text-[11px] font-medium transition-colors ${
                  linkFilterValue === opt.key
                    ? "bg-white text-[#1649FF] shadow-xs ring-1 ring-[#CDD9FF]"
                    : "text-[#687082] hover:text-[#23292E]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface NumberFilterBodyProps {
  minValue: string;
  maxValue: string;
  onChangeRange: (nextMin: string, nextMax: string) => void;
  exactSearchValue?: string;
  onChangeExactSearch?: (next: string) => void;
  exactSearchPlaceholder?: string;
  presets?: QuickPresetOption[];
  step?: number;
  unitSuffix?: string;
}

export function NumberFilterBody({
  minValue,
  maxValue,
  onChangeRange,
  exactSearchValue,
  onChangeExactSearch,
  exactSearchPlaceholder = "Ex.: #35",
  presets = [],
  step = 1,
  unitSuffix,
}: NumberFilterBodyProps) {
  const [draftMin, setDraftMin] = useState(minValue);
  const [draftMax, setDraftMax] = useState(maxValue);
  const [draftExact, setDraftExact] = useState(exactSearchValue ?? "");

  useEffect(() => {
    setDraftMin(minValue);
  }, [minValue]);

  useEffect(() => {
    setDraftMax(maxValue);
  }, [maxValue]);

  useEffect(() => {
    setDraftExact(exactSearchValue ?? "");
  }, [exactSearchValue]);

  useEffect(() => {
    if (draftMin === minValue && draftMax === maxValue) return;
    const timer = window.setTimeout(() => {
      onChangeRange(draftMin, draftMax);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [draftMin, draftMax, minValue, maxValue, onChangeRange]);

  useEffect(() => {
    if (!onChangeExactSearch || draftExact === (exactSearchValue ?? "")) return;
    const timer = window.setTimeout(() => {
      onChangeExactSearch(draftExact);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [draftExact, exactSearchValue, onChangeExactSearch]);

  return (
    <div className="space-y-2.5">
      {presets.length > 0 && (
        <div className="space-y-1">
          <span className="block px-0.5 text-[11px] font-medium text-[#687082]">
            Atalhos rápidos
          </span>
          <div className="flex flex-wrap gap-1">
            {presets.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={preset.onSelect}
                className={`rounded-[6px] border px-2 py-1 text-[11px] font-medium transition-colors tabular-nums ${
                  preset.active
                    ? "border-[#1649FF] bg-[#EEF2FF] text-[#1649FF]"
                    : "border-[#E5E8EC] bg-white text-[#404555] hover:bg-[#F6F8F9]"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {onChangeExactSearch !== undefined && (
        <div className="space-y-1">
          <label className="block px-0.5 text-[11px] font-medium text-[#687082]">
            Código ou número
          </label>
          <input
            type="text"
            value={draftExact}
            onChange={(e) => setDraftExact(e.target.value)}
            placeholder={exactSearchPlaceholder}
            className="h-8 w-full rounded-[6px] border border-[#E5E8EC] bg-white px-2.5 font-mono text-xs text-[#23292E] tabular-nums placeholder:font-sans placeholder:text-[#8B93A4] focus:border-[#1649FF] focus:outline-none"
          />
        </div>
      )}

      <div className="space-y-1">
        <span className="block px-0.5 text-[11px] font-medium text-[#687082]">
          Intervalo numérico {unitSuffix ? `(${unitSuffix})` : ""}
        </span>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-0.5 block text-[10px] text-[#8B93A4]">
              Mínimo
            </label>
            <input
              type="number"
              min={0}
              step={step}
              value={draftMin}
              onChange={(e) => setDraftMin(e.target.value)}
              placeholder="Mín."
              className="h-8 w-full rounded-[6px] border border-[#E5E8EC] bg-white px-2 text-xs text-[#23292E] tabular-nums placeholder:text-[#8B93A4] focus:border-[#1649FF] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-0.5 block text-[10px] text-[#8B93A4]">
              Máximo
            </label>
            <input
              type="number"
              min={0}
              step={step}
              value={draftMax}
              onChange={(e) => setDraftMax(e.target.value)}
              placeholder="Máx."
              className="h-8 w-full rounded-[6px] border border-[#E5E8EC] bg-white px-2 text-xs text-[#23292E] tabular-nums placeholder:text-[#8B93A4] focus:border-[#1649FF] focus:outline-none"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

interface DateFilterBodyProps {
  fromDate: string;
  toDate: string;
  onChangeRange: (nextFrom: string, nextTo: string) => void;
  monthValue?: string;
  onChangeMonth?: (nextMonth: string) => void;
  presets?: QuickPresetOption[];
}

export function DateFilterBody({
  fromDate,
  toDate,
  onChangeRange,
  monthValue,
  onChangeMonth,
  presets = [],
}: DateFilterBodyProps) {
  return (
    <div className="space-y-2.5">
      {presets.length > 0 && (
        <div className="space-y-1">
          <span className="block px-0.5 text-[11px] font-medium text-[#687082]">
            Situação de prazo
          </span>
          <div className="flex flex-wrap gap-1">
            {presets.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={preset.onSelect}
                className={`rounded-[6px] border px-2 py-1 text-[11px] font-medium transition-colors ${
                  preset.active
                    ? "border-[#1649FF] bg-[#EEF2FF] text-[#1649FF]"
                    : "border-[#E5E8EC] bg-white text-[#404555] hover:bg-[#F6F8F9]"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {onChangeMonth !== undefined && (
        <div className="space-y-1">
          <label className="block px-0.5 text-[11px] font-medium text-[#687082]">
            Mês específico
          </label>
          <input
            type="month"
            value={monthValue || ""}
            onChange={(e) => onChangeMonth(e.target.value)}
            className="h-8 w-full rounded-[6px] border border-[#E5E8EC] bg-white px-2 text-xs text-[#23292E] tabular-nums focus:border-[#1649FF] focus:outline-none"
          />
        </div>
      )}

      <div className="space-y-1">
        <span className="block px-0.5 text-[11px] font-medium text-[#687082]">
          Período (De — Até)
        </span>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-0.5 block text-[10px] text-[#8B93A4]">
              De
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => onChangeRange(e.target.value, toDate)}
              className="h-8 w-full rounded-[6px] border border-[#E5E8EC] bg-white px-2 text-[11px] text-[#23292E] tabular-nums focus:border-[#1649FF] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-0.5 block text-[10px] text-[#8B93A4]">
              Até
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => onChangeRange(fromDate, e.target.value)}
              className="h-8 w-full rounded-[6px] border border-[#E5E8EC] bg-white px-2 text-[11px] text-[#23292E] tabular-nums focus:border-[#1649FF] focus:outline-none"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
