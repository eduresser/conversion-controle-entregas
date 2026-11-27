"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Inbox,
  Kanban,
  Layers,
  Plus,
  Search,
  Table2,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  DELIVERY_TYPE_LABELS,
  STATUS_DOT_CLASSES,
  STATUS_LABELS,
  getDeliveryCode,
} from "@/lib/labels";
import type {
  DeliveriesLayoutMode,
  DeliveryItem,
  QuickFilterKey,
  UserRole,
  WorkspaceView,
} from "@/lib/types";

interface CommandPaletteProps {
  isOpen: boolean;
  token: string;
  role: UserRole;
  referenceDate: string;
  onClose: () => void;
  onSelectDelivery: (deliveryId: number) => void;
  onNavigateView: (view: WorkspaceView) => void;
  onChangeLayoutMode: (mode: DeliveriesLayoutMode) => void;
  onApplyQuickFilter: (filter: QuickFilterKey) => void;
  onOpenNewDelivery?: () => void;
}

interface ActionEntry {
  id: string;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

export function CommandPalette({
  isOpen,
  token,
  role,
  referenceDate,
  onClose,
  onSelectDelivery,
  onNavigateView,
  onChangeLayoutMode,
  onApplyQuickFilter,
  onOpenNewDelivery,
}: CommandPaletteProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<DeliveryItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setResults([]);
      setActiveIndex(0);
      return;
    }
    inputRef.current?.focus();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      const res = await api.listDeliveries(token, {
        page: 1,
        page_size: 8,
        search: trimmed,
        reference_date: referenceDate,
      });
      if (!cancelled) {
        setSearching(false);
        setResults(res.ok ? res.data.items : []);
        setActiveIndex(0);
      }
    }, 160);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, query, token, referenceDate]);

  const actions = useMemo<ActionEntry[]>(() => {
    const base: ActionEntry[] = [
      {
        id: "view-deliveries",
        label: role === "analyst" ? "Ir para Entregas" : "Ir para Minhas Entregas",
        hint: "Navegação",
        icon: Layers,
        run: () => {
          onNavigateView("deliveries");
          onClose();
        },
      },
      {
        id: "view-inbox",
        label:
          role === "analyst" ? "Ir para Fila de Ação" : "Ir para Aprovações Pendentes",
        hint: "Navegação",
        icon: Inbox,
        run: () => {
          onNavigateView("inbox");
          onClose();
        },
      },
      {
        id: "view-insights",
        label:
          role === "analyst" ? "Ir para Indicadores & BI" : "Ir para Resumo da Conta",
        hint: "Navegação",
        icon: BarChart3,
        run: () => {
          onNavigateView("insights");
          onClose();
        },
      },
      {
        id: "layout-table",
        label: "Alternar para visão em Tabela",
        hint: "Visualização",
        icon: Table2,
        run: () => {
          onNavigateView("deliveries");
          onChangeLayoutMode("table");
          onClose();
        },
      },
      {
        id: "layout-board",
        label: "Alternar para Quadro Kanban",
        hint: "Visualização",
        icon: Kanban,
        run: () => {
          onNavigateView("deliveries");
          onChangeLayoutMode("board");
          onClose();
        },
      },
      {
        id: "filter-overdue",
        label: "Filtrar entregas em atraso",
        hint: "Filtro rápido",
        icon: AlertTriangle,
        run: () => {
          onNavigateView("deliveries");
          onApplyQuickFilter("overdue");
          onClose();
        },
      },
    ];

    if (role === "analyst" && onOpenNewDelivery) {
      base.unshift({
        id: "create-delivery",
        label: "Cadastrar nova entrega",
        hint: "Ação",
        icon: Plus,
        run: () => {
          onClose();
          onOpenNewDelivery();
        },
      });
    }

    const q = query.trim().toLowerCase();
    if (!q) {
      return base;
    }
    return base.filter((entry) => entry.label.toLowerCase().includes(q));
  }, [
    role,
    query,
    onNavigateView,
    onChangeLayoutMode,
    onApplyQuickFilter,
    onOpenNewDelivery,
    onClose,
  ]);

  const totalItems = results.length + actions.length;

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (totalItems === 0) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % totalItems);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + totalItems) % totalItems);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (activeIndex < results.length) {
        const chosen = results[activeIndex];
        if (chosen) {
          onClose();
          onSelectDelivery(chosen.id);
        }
      } else {
        const chosenAction = actions[activeIndex - results.length];
        chosenAction?.run();
      }
    }
  };

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[12vh]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Busca rápida e comandos"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-xl overflow-hidden rounded-[12px] border border-[#E5E8EC] bg-white shadow-[0_20px_50px_rgba(14,14,16,0.22)]"
      >
        <div className="flex items-center gap-2.5 border-b border-[#E5E8EC] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[#687082]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder={
              role === "analyst"
                ? "Buscar por #ID, título, cliente ou comando..."
                : "Buscar entrega por #ID, título ou comando..."
            }
            className="w-full bg-transparent text-sm text-[#23292E] placeholder:text-[#8B93A4] focus:outline-none"
          />
          <kbd className="rounded border border-[#E5E8EC] bg-[#F6F8F9] px-1.5 py-0.5 text-[10px] text-[#687082]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2">
          {searching && (
            <p className="px-3 py-2 text-xs text-[#687082]">Buscando entregas...</p>
          )}

          {results.length > 0 && (
            <div className="mb-2">
              <p className="px-2.5 py-1 text-[11px] font-medium text-[#8B93A4]">
                Entregas encontradas
              </p>
              {results.map((item, idx) => {
                const selected = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      onClose();
                      onSelectDelivery(item.id);
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-[8px] px-2.5 py-2 text-left text-xs ${
                      selected
                        ? "bg-[#EEF2FF] text-[#23292E]"
                        : "text-[#404555] hover:bg-[#F6F8F9]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-[#687082] tabular-nums">
                          {getDeliveryCode(item.legacy_id, item.id)}
                        </span>
                        <span className="truncate font-medium text-[#23292E]">
                          {item.title}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-[#687082]">
                        {role === "analyst" ? `${item.client_name} · ` : ""}
                        {DELIVERY_TYPE_LABELS[item.delivery_type] || item.delivery_type}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-[#404555]">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          STATUS_DOT_CLASSES[item.status] || "bg-slate-400"
                        }`}
                      />
                      {STATUS_LABELS[item.status] || item.status}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {actions.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-[11px] font-medium text-[#8B93A4]">
                Atalhos rápidos
              </p>
              {actions.map((entry, idx) => {
                const globalIdx = results.length + idx;
                const selected = globalIdx === activeIndex;
                const Icon = entry.icon;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(globalIdx)}
                    onClick={entry.run}
                    className={`flex w-full items-center justify-between rounded-[8px] px-2.5 py-2 text-left text-xs ${
                      selected
                        ? "bg-[#EEF2FF] text-[#1649FF]"
                        : "text-[#404555] hover:bg-[#F6F8F9]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 font-medium">
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{entry.label}</span>
                    </span>
                    <span className="flex items-center gap-1 text-[11px] text-[#8B93A4]">
                      <span>{entry.hint}</span>
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {!searching && totalItems === 0 && (
            <p className="px-3 py-6 text-center text-xs text-[#687082]">
              Nenhum resultado para &ldquo;{query}&rdquo;.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
