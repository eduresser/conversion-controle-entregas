"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Calendar, Check, FlaskConical, Search, Users, X } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { CUTOFF_REFERENCE_DATE, formatDatePtBr } from "@/lib/labels";
import type { DemoUserItem } from "@/lib/types";
import {
  parseWorkspaceUrlState,
  sanitizeInternalPath,
  serializeWorkspaceUrl,
} from "@/lib/url-state";

export function DemoCapsule() {
  const router = useRouter();
  const {
    user,
    demoUsers,
    referenceDate,
    referenceMode,
    setReferencePreset,
    setCustomReferenceDate,
    loginAsDemoUser,
  } = useAuth();

  const [open, setOpen] = useState(false);
  const [switchingEmail, setSwitchingEmail] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState("");

  const filteredClients = useMemo(() => {
    const clients = demoUsers.filter((item) => item.role === "client");
    const q = filterQuery.trim().toLowerCase();
    if (!q) {
      return clients;
    }
    return clients.filter(
      (item) =>
        (item.client_name || "").toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q)
    );
  }, [demoUsers, filterQuery]);

  if (!user) {
    return null;
  }

  const analystDemos = demoUsers.filter((item) => item.role === "analyst");

  const syncRefDateInCurrentUrl = (nextRefParam: string | null) => {
    if (typeof window === "undefined") {
      return;
    }
    const currentParams = new URLSearchParams(window.location.search);
    if (!nextRefParam || nextRefParam === "cutoff" || nextRefParam === CUTOFF_REFERENCE_DATE) {
      currentParams.delete("ref_date");
    } else {
      currentParams.set("ref_date", nextRefParam);
    }
    const qs = currentParams.toString();
    const nextUrl = qs
      ? `${window.location.pathname}?${qs}`
      : window.location.pathname;
    router.replace(nextUrl, { scroll: false });
  };

  const handlePresetClick = (mode: "cutoff" | "today") => {
    setReferencePreset(mode);
    syncRefDateInCurrentUrl(mode === "today" ? "today" : null);
  };

  const handleCustomDateChange = (isoDate: string) => {
    setCustomReferenceDate(isoDate);
    syncRefDateInCurrentUrl(
      isoDate === CUTOFF_REFERENCE_DATE ? null : isoDate
    );
  };

  const handleSwitch = async (target: DemoUserItem) => {
    if (target.email === user.email) {
      setOpen(false);
      return;
    }
    const previousUser = user;
    setSwitchingEmail(target.email);
    const res = await loginAsDemoUser(target);
    setSwitchingEmail(null);
    if (res.ok) {
      setOpen(false);
      if (typeof window === "undefined") {
        router.push("/");
        return;
      }
      const pathname = window.location.pathname;
      const search = window.location.search;
      if (pathname === "/") {
        const params = new URLSearchParams(search);
        const sanitized = parseWorkspaceUrlState(params, res.user);
        if (
          res.user?.role === "client" &&
          res.user.client_id !== previousUser.client_id
        ) {
          sanitized.deliveryId = null;
          sanitized.notice = null;
        }
        router.replace(serializeWorkspaceUrl(sanitized), { scroll: false });
      } else {
        router.replace(sanitizeInternalPath(`${pathname}${search}`, res.user));
      }
    }
  };

  return (
    <div className="fixed right-4 bottom-4 z-40">
      {open ? (
        <div className="modal-panel w-[336px] max-w-[calc(100vw-2rem)] rounded-[12px] border border-[#24262D] bg-[#0E0E10] p-3.5 text-zinc-100 shadow-[0_16px_40px_rgba(14,14,16,0.28)]">
          <div className="flex items-center justify-between border-b border-[#24262D] pb-2.5">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-3.5 w-3.5 text-[#1649FF]" />
              <span className="text-xs font-semibold text-white">
                Modo Avaliação
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
              aria-label="Minimizar cápsula de avaliação"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-3">
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <Calendar className="h-3 w-3" />
              Data de referência para cálculo de atraso
            </p>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => handlePresetClick("cutoff")}
                className={`pressable rounded-[6px] px-2.5 py-1.5 text-xs font-medium tabular-nums ${
                  referenceMode === "cutoff"
                    ? "bg-[#1649FF] text-white"
                    : "bg-[#17181C] text-zinc-300 hover:bg-zinc-800"
                }`}
              >
                31/10/2026 (Base)
              </button>
              <button
                type="button"
                onClick={() => handlePresetClick("today")}
                className={`pressable rounded-[6px] px-2.5 py-1.5 text-xs font-medium ${
                  referenceMode === "today"
                    ? "bg-[#1649FF] text-white"
                    : "bg-[#17181C] text-zinc-300 hover:bg-zinc-800"
                }`}
              >
                Data de hoje
              </button>
            </div>
            <input
              type="date"
              aria-label="Data personalizada de referência"
              value={referenceDate}
              onChange={(e) => handleCustomDateChange(e.target.value)}
              className="mt-1.5 h-8 w-full rounded-[6px] border border-[#24262D] bg-[#17181C] px-2.5 text-xs text-zinc-200 tabular-nums focus:border-[#1649FF] focus:outline-none"
            />
          </div>

          {demoUsers.length > 0 && (
            <div className="mt-3.5 border-t border-[#24262D] pt-3">
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                <Users className="h-3 w-3" />
                Alternar perfil em 1 clique
              </p>

              <div className="mt-1.5 space-y-1">
                {analystDemos.map((demo) => {
                  const active = demo.email === user.email;
                  return (
                    <button
                      key={demo.email}
                      type="button"
                      disabled={switchingEmail !== null}
                      onClick={() => void handleSwitch(demo)}
                      className={`flex w-full items-center justify-between rounded-[6px] px-2.5 py-1.5 text-left text-xs ${
                        active
                          ? "bg-[#1649FF]/20 font-semibold text-white ring-1 ring-[#1649FF]"
                          : "bg-[#17181C] text-zinc-300 hover:bg-zinc-800"
                      }`}
                    >
                      <span className="truncate">{demo.full_name}</span>
                      {active ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[#1649FF]" />
                      ) : (
                        <span className="text-[10px] text-zinc-400">
                          {switchingEmail === demo.email ? "..." : "Agência"}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="relative mt-2">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2 text-zinc-500" />
                <input
                  type="search"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  placeholder="Filtrar conta de cliente..."
                  className="h-7 w-full rounded-[6px] border border-[#24262D] bg-[#17181C] pr-2 pl-7 text-[11px] text-zinc-200 placeholder:text-zinc-500 focus:border-[#1649FF] focus:outline-none"
                />
              </div>

              <div className="mt-1.5 max-h-38 space-y-1 overflow-y-auto pr-0.5">
                {filteredClients.map((demo) => {
                  const active = demo.email === user.email;
                  return (
                    <button
                      key={demo.email}
                      type="button"
                      disabled={switchingEmail !== null}
                      onClick={() => void handleSwitch(demo)}
                      className={`flex w-full items-center justify-between rounded-[6px] px-2.5 py-1.5 text-left text-xs ${
                        active
                          ? "bg-[#1649FF]/20 font-semibold text-white ring-1 ring-[#1649FF]"
                          : "text-zinc-300 hover:bg-[#17181C]"
                      }`}
                    >
                      <span className="truncate">
                        {demo.client_name || demo.full_name}
                      </span>
                      {active ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[#1649FF]" />
                      ) : (
                        <span className="ml-2 shrink-0 text-[10px] text-zinc-500">
                          {switchingEmail === demo.email ? "..." : "Cliente"}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="pressable flex items-center gap-2 rounded-full border border-[#24262D] bg-[#0E0E10] px-3.5 py-2 text-xs font-medium text-zinc-200 shadow-[0_8px_24px_rgba(14,14,16,0.18)] hover:border-zinc-600 hover:text-white"
        >
          <span className="h-2 w-2 rounded-full bg-[#1649FF]" />
          <span>Avaliação</span>
          <span className="text-zinc-500">·</span>
          <span className="tabular-nums text-zinc-300">
            {formatDatePtBr(referenceDate)}
          </span>
        </button>
      )}
    </div>
  );
}
