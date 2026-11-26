"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  CalendarClock,
  ChevronDown,
  Layers,
  LogOut,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { CUTOFF_REFERENCE_DATE, formatDatePtBr } from "@/lib/labels";
import type { DemoUserItem } from "@/lib/types";

export function AppHeader() {
  const router = useRouter();
  const {
    user,
    demoUsers,
    referenceDate,
    referenceMode,
    setReferencePreset,
    setCustomReferenceDate,
    loginAsDemoUser,
    logout,
  } = useAuth();

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [switchingEmail, setSwitchingEmail] = useState<string | null>(null);

  if (!user) {
    return null;
  }

  const handleLogout = () => {
    setSwitcherOpen(false);
    logout();
    router.replace("/login");
  };

  const handleSwitchProfile = async (target: DemoUserItem) => {
    if (target.email === user.email) {
      setSwitcherOpen(false);
      return;
    }
    setSwitchingEmail(target.email);
    const res = await loginAsDemoUser(target);
    setSwitchingEmail(null);
    setSwitcherOpen(false);
    if (res.ok) {
      router.push("/");
    }
  };

  const analystDemos = demoUsers.filter((item) => item.role === "analyst");
  const clientDemos = demoUsers.filter((item) => item.role === "client");

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="group flex items-center gap-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs transition group-hover:bg-indigo-700">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-slate-900">
                  Conversion
                </span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  Controle de Entregas
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {user.role === "analyst"
                  ? "Torre Operacional & Diagnóstico Star Schema"
                  : `Portal de Acompanhamento · ${user.client_name || "Cliente"}`}
              </p>
            </div>
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/90 p-1">
            <span className="hidden items-center gap-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 xl:inline-flex">
              <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
              Referência SLA
            </span>
            <button
              type="button"
              onClick={() => setReferencePreset("cutoff")}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition tabular-nums ${
                referenceMode === "cutoff"
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-white hover:text-slate-900"
              }`}
              title="Avalia atrasos em aberto considerando a data de corte da planilha original (31/10/2026)"
            >
              Corte Planilha (31/10/2026)
            </button>
            <button
              type="button"
              onClick={() => setReferencePreset("today")}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                referenceMode === "today"
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-white hover:text-slate-900"
              }`}
              title="Avalia atrasos em aberto considerando a data atual"
            >
              Hoje
            </button>
            <div className="relative flex items-center">
              <input
                type="date"
                aria-label="Data de referência personalizada"
                value={referenceDate}
                onChange={(e) => setCustomReferenceDate(e.target.value)}
                className={`h-7 rounded-md border px-2 text-xs font-medium tabular-nums focus:border-indigo-500 focus:outline-none ${
                  referenceMode === "custom"
                    ? "border-indigo-600 bg-indigo-50 text-indigo-800"
                    : "border-slate-200 bg-white text-slate-700"
                }`}
              />
            </div>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setSwitcherOpen((prev) => !prev)}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-left shadow-2xs transition hover:border-slate-300 hover:bg-slate-50"
            >
              {user.role === "analyst" ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-600/20">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Analista
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                  <Building2 className="h-3.5 w-3.5" />
                  Cliente: {user.client_name}
                </span>
              )}
              <span className="hidden max-w-[160px] truncate text-xs font-medium text-slate-700 md:inline">
                {user.full_name}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>

            {switcherOpen && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setSwitcherOpen(false)}
                />
                <div className="absolute right-0 z-30 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                  <div className="border-b border-slate-100 px-2.5 py-2">
                    <p className="text-xs font-semibold text-slate-900">
                      {user.full_name}
                    </p>
                    <p className="text-[11px] text-slate-500">{user.email}</p>
                    <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                      SLA avaliado em:{" "}
                      <strong className="font-semibold text-slate-700">
                        {formatDatePtBr(referenceDate)}
                      </strong>
                      {referenceDate === CUTOFF_REFERENCE_DATE
                        ? " (corte da base)"
                        : ""}
                    </p>
                  </div>

                  {demoUsers.length > 0 && (
                    <div className="py-1.5">
                      <p className="flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        <Users className="h-3 w-3" />
                        Troca Rápida de Perfil (Avaliação)
                      </p>

                      {analystDemos.map((demo) => {
                        const isCurrent = demo.email === user.email;
                        return (
                          <button
                            key={demo.email}
                            type="button"
                            disabled={switchingEmail !== null}
                            onClick={() => void handleSwitchProfile(demo)}
                            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                              isCurrent
                                ? "bg-indigo-50/80 font-semibold text-indigo-800"
                                : "text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            <span className="truncate">{demo.full_name}</span>
                            <span className="ml-2 shrink-0 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                              {switchingEmail === demo.email
                                ? "Entrando..."
                                : isCurrent
                                  ? "Ativo"
                                  : "Agência"}
                            </span>
                          </button>
                        );
                      })}

                      <div className="my-1 border-t border-slate-100" />

                      {clientDemos.map((demo) => {
                        const isCurrent = demo.email === user.email;
                        return (
                          <button
                            key={demo.email}
                            type="button"
                            disabled={switchingEmail !== null}
                            onClick={() => void handleSwitchProfile(demo)}
                            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                              isCurrent
                                ? "bg-emerald-50/80 font-semibold text-emerald-800"
                                : "text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            <span className="truncate">
                              {demo.client_name || demo.full_name}
                            </span>
                            <span className="ml-2 shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                              {switchingEmail === demo.email
                                ? "Entrando..."
                                : isCurrent
                                  ? "Ativo"
                                  : "Cliente"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="border-t border-slate-100 pt-1.5">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Encerrar sessão
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
