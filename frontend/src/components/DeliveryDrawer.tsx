"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronDown, ChevronUp, X } from "lucide-react";
import { api } from "@/lib/api";
import type {
  DeliveryDetail,
  MetadataResponse,
  UserRole,
} from "@/lib/types";
import { DeliveryInspectorContent } from "./DeliveryInspectorContent";

interface DeliveryDrawerProps {
  deliveryId: number | null;
  orderedIds: number[];
  role: UserRole;
  token: string;
  referenceDate: string;
  refDateParam?: string | null;
  returnHref?: string;
  metadata: MetadataResponse | null;
  onClose: () => void;
  onSelectDelivery: (id: number) => void;
  onDeliveryMutated: () => void;
  onUnavailableDelivery?: (reason: "restricted" | "missing") => void;
}

export function DeliveryDrawer({
  deliveryId,
  orderedIds,
  role,
  token,
  referenceDate,
  refDateParam = null,
  returnHref = "/",
  metadata,
  onClose,
  onSelectDelivery,
  onDeliveryMutated,
  onUnavailableDelivery,
}: DeliveryDrawerProps) {
  const [detail, setDetail] = useState<DeliveryDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(
    async (id: number) => {
      setLoading(true);
      setError(null);
      const res = await api.getDeliveryById(token, id, referenceDate);
      setLoading(false);
      if (!res.ok) {
        if (res.status === 403 && onUnavailableDelivery) {
          onUnavailableDelivery("restricted");
          return;
        }
        if (res.status === 404 && onUnavailableDelivery) {
          onUnavailableDelivery("missing");
          return;
        }
        setError(res.error);
        return;
      }
      setDetail(res.data);
    },
    [token, referenceDate, onUnavailableDelivery]
  );

  useEffect(() => {
    if (deliveryId === null) {
      setDetail(null);
      return;
    }
    void loadDetail(deliveryId);
  }, [deliveryId, loadDetail]);

  const currentIdx =
    deliveryId !== null ? orderedIds.indexOf(deliveryId) : -1;
  const prevId = currentIdx > 0 ? orderedIds[currentIdx - 1] : null;
  const nextId =
    currentIdx >= 0 && currentIdx < orderedIds.length - 1
      ? orderedIds[currentIdx + 1]
      : null;

  useEffect(() => {
    if (deliveryId === null) {
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT");
      if (e.key === "Escape") {
        onClose();
      } else if (!isInput && e.key === "ArrowUp" && prevId !== null) {
        e.preventDefault();
        onSelectDelivery(prevId);
      } else if (!isInput && e.key === "ArrowDown" && nextId !== null) {
        e.preventDefault();
        onSelectDelivery(nextId);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [deliveryId, prevId, nextId, onClose, onSelectDelivery]);

  if (deliveryId === null) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div
        className="drawer-backdrop fixed inset-0 bg-black/30"
        onClick={onClose}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Detalhes da entrega"
        className="drawer-panel relative z-10 flex h-full w-full max-w-[580px] flex-col border-l border-[#E5E8EC] bg-white shadow-[-16px_0_40px_rgba(14,14,16,0.12)]"
      >
        <div className="flex items-center justify-between border-b border-[#E5E8EC] px-5 py-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={prevId === null}
              onClick={() => prevId !== null && onSelectDelivery(prevId)}
              title="Entrega anterior (↑)"
              aria-label="Entrega anterior"
              className="pressable inline-flex h-7 w-7 items-center justify-center rounded-[6px] border border-[#E5E8EC] text-[#404555] hover:bg-[#F6F8F9] disabled:opacity-35"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={nextId === null}
              onClick={() => nextId !== null && onSelectDelivery(nextId)}
              title="Próxima entrega (↓)"
              aria-label="Próxima entrega"
              className="pressable inline-flex h-7 w-7 items-center justify-center rounded-[6px] border border-[#E5E8EC] text-[#404555] hover:bg-[#F6F8F9] disabled:opacity-35"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={(() => {
                const qp = new URLSearchParams();
                if (returnHref && returnHref !== "/") {
                  qp.set("from", returnHref);
                }
                if (refDateParam) {
                  qp.set("ref_date", refDateParam);
                }
                const qs = qp.toString();
                return qs
                  ? `/deliveries/${deliveryId}?${qs}`
                  : `/deliveries/${deliveryId}`;
              })()}
              className="inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 text-xs font-medium text-[#687082] hover:bg-[#F6F8F9] hover:text-[#23292E]"
            >
              <span>Página completa</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar painel"
              className="pressable rounded-[6px] p-1.5 text-[#687082] hover:bg-[#F6F8F9] hover:text-[#23292E]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          {loading && !detail ? (
            <div className="space-y-4">
              <div className="h-6 w-2/3 animate-pulse rounded bg-slate-100" />
              <div className="h-16 animate-pulse rounded-[10px] bg-slate-100" />
              <div className="h-44 animate-pulse rounded-[10px] bg-slate-100" />
            </div>
          ) : error ? (
            <div className="rounded-[8px] border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
              {error}
            </div>
          ) : detail ? (
            <DeliveryInspectorContent
              role={role}
              token={token}
              referenceDate={referenceDate}
              delivery={detail}
              metadata={metadata}
              onUpdated={(updated) => {
                setDetail(updated);
                onDeliveryMutated();
              }}
            />
          ) : null}
        </div>
      </aside>
    </div>
  );
}
