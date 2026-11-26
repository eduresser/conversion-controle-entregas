"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  KeyRound,
  Layers,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import type { DemoUserItem } from "@/lib/types";

export default function LoginPage() {
  const router = useRouter();
  const {
    user,
    token,
    isHydrated,
    demoUsers,
    loginWithCredentials,
    loginAsDemoUser,
  } = useAuth();

  const [email, setEmail] = useState("analista@conversion.com.br");
  const [password, setPassword] = useState("conversion123");
  const [loadingForm, setLoadingForm] = useState(false);
  const [loadingDemoEmail, setLoadingDemoEmail] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isHydrated && token && user) {
      router.replace("/");
    }
  }, [isHydrated, token, user, router]);

  const handleCredentialsSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setLoadingForm(true);
    const result = await loginWithCredentials(email, password);
    setLoadingForm(false);
    if (!result.ok) {
      setErrorMessage(result.error || "Não foi possível autenticar.");
      return;
    }
    router.replace("/");
  };

  const handleQuickDemoLogin = async (demoUser: DemoUserItem) => {
    setErrorMessage(null);
    setLoadingDemoEmail(demoUser.email);
    const result = await loginAsDemoUser(demoUser);
    setLoadingDemoEmail(null);
    if (!result.ok) {
      setErrorMessage(result.error || "Falha ao autenticar conta de demonstração.");
      return;
    }
    router.replace("/");
  };

  const analystAccounts = demoUsers.filter((item) => item.role === "analyst");
  const clientAccounts = demoUsers.filter((item) => item.role === "client");

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-5xl">
        <div className="mb-8 flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Layers className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                Conversion · Controle de Entregas
              </h1>
              <p className="text-xs text-slate-600">
                Torre operacional de SLA, pipeline analítico saneado e portal de aprovações do cliente
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            <Sparkles className="h-3.5 w-3.5" />
            Base saneada: 995 entregas únicas · 25 clientes
          </span>
        </div>

        {errorMessage && (
          <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
            {errorMessage}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5">
            <div className="mb-5">
              <h2 className="text-base font-bold text-slate-900">
                Entrar com Credenciais
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Acesse como analista da agência ou portal exclusivo de um cliente.
              </p>
            </div>

            <form onSubmit={handleCredentialsSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  E-mail corporativo
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="analista@conversion.com.br"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Senha
                </label>
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loadingForm || loadingDemoEmail !== null}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                {loadingForm ? "Autenticando..." : "Acessar Plataforma"}
              </button>
            </form>

            <div className="mt-6 rounded-xl border border-slate-100 bg-slate-50 p-3.5 text-[11px] leading-relaxed text-slate-600">
              <p className="font-semibold text-slate-800">
                Isolamento de visibilidade garantido
              </p>
              <p className="mt-0.5">
                Contas de cliente enxergam e aprovam exclusivamente entregas da própria empresa. Analistas visualizam toda a carteira, anomalias saneadas da planilha e alertas de redistribuição.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-7 space-y-5">
            <div>
              <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-600/20">
                Ambiente de Demonstração
              </span>
              <h2 className="mt-2 text-base font-bold text-slate-900">
                Acesso Rápido para Avaliação (1 clique)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Clique em qualquer perfil abaixo para entrar imediatamente sem digitar senha.
              </p>
            </div>

            {demoUsers.length === 0 ? (
              <div className="space-y-2.5">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-14 animate-pulse rounded-xl bg-slate-100"
                  />
                ))}
              </div>
            ) : (
              <div className="space-y-5">
                <div>
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-700">
                    <ShieldCheck className="h-4 w-4" />
                    Visão Agência (Analista)
                  </h3>
                  <div className="grid grid-cols-1 gap-2.5">
                    {analystAccounts.map((item) => {
                      const isBusy = loadingDemoEmail === item.email;
                      return (
                        <button
                          key={item.email}
                          type="button"
                          disabled={loadingDemoEmail !== null || loadingForm}
                          onClick={() => void handleQuickDemoLogin(item)}
                          className="group flex w-full items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 text-left transition hover:border-indigo-400 hover:bg-indigo-50 disabled:opacity-60"
                        >
                          <div>
                            <p className="text-xs font-bold text-slate-900">
                              {item.full_name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-600">
                              {item.email} · Visão completa de squads, SLA em aberto vs. histórico e redistribuição (Bruno)
                            </p>
                          </div>
                          <span className="ml-3 inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition group-hover:bg-indigo-700">
                            {isBusy ? "Entrando..." : "Entrar"}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
                    <Building2 className="h-4 w-4" />
                    Visão Cliente (Portal de Aprovações)
                  </h3>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {clientAccounts.map((item) => {
                      const isBusy = loadingDemoEmail === item.email;
                      return (
                        <button
                          key={item.email}
                          type="button"
                          disabled={loadingDemoEmail !== null || loadingForm}
                          onClick={() => void handleQuickDemoLogin(item)}
                          className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 text-left transition hover:border-emerald-400 hover:bg-emerald-50/30 disabled:opacity-60"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                                Portal do Cliente
                              </span>
                              <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-700" />
                            </div>
                            <p className="mt-2 text-xs font-bold text-slate-900">
                              {item.client_name || item.full_name}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-slate-500">
                              {item.email}
                            </p>
                          </div>
                          <span className="mt-2.5 text-[11px] font-semibold text-emerald-700">
                            {isBusy
                              ? "Autenticando..."
                              : "Acessar fila de aprovações"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
