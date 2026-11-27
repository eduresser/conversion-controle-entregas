"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ArrowRight, Search } from "lucide-react";
import { ConversionLogo } from "@/components/ConversionLogo";
import { useAuth } from "@/lib/auth-context";
import type { DemoUserItem } from "@/lib/types";
import { sanitizeInternalPath } from "@/lib/url-state";

function LoginScreen() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    user,
    isHydrated,
    demoUsers,
    loginWithCredentials,
    loginAsDemoUser,
  } = useAuth();

  const rawNextParam = searchParams.get("next");
  const previewReturnPath = useMemo(
    () => sanitizeInternalPath(rawNextParam),
    [rawNextParam]
  );

  const [email, setEmail] = useState("analista@conversion.com.br");
  const [password, setPassword] = useState("conversion123");
  const [submitting, setSubmitting] = useState(false);
  const [quickEmail, setQuickEmail] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [demoTab, setDemoTab] = useState<"analyst" | "client">("analyst");
  const [clientFilter, setClientFilter] = useState("");

  useEffect(() => {
    if (isHydrated && user) {
      router.replace(sanitizeInternalPath(rawNextParam, user));
    }
  }, [isHydrated, user, rawNextParam, router]);

  const handleFormSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    const result = await loginWithCredentials(email, password);
    setSubmitting(false);
    if (!result.ok) {
      setErrorMessage(result.error || "Não foi possível autenticar.");
      return;
    }
    router.replace(sanitizeInternalPath(rawNextParam, result.user));
  };

  const handleQuickDemo = async (demo: DemoUserItem) => {
    setErrorMessage(null);
    setQuickEmail(demo.email);
    const result = await loginAsDemoUser(demo);
    setQuickEmail(null);
    if (!result.ok) {
      setErrorMessage(
        result.error || "Falha ao autenticar conta de demonstração."
      );
      return;
    }
    router.replace(sanitizeInternalPath(rawNextParam, result.user));
  };

  const analystDemos = useMemo(
    () => demoUsers.filter((d) => d.role === "analyst"),
    [demoUsers]
  );

  const filteredClients = useMemo(() => {
    const clients = demoUsers.filter((d) => d.role === "client");
    const q = clientFilter.trim().toLowerCase();
    if (!q) {
      return clients;
    }
    return clients.filter(
      (d) =>
        (d.client_name || "").toLowerCase().includes(q) ||
        d.email.toLowerCase().includes(q)
    );
  }, [demoUsers, clientFilter]);

  return (
    <div className="grid min-h-screen grid-cols-1 bg-white lg:grid-cols-12">
      <section className="relative flex flex-col justify-between overflow-hidden bg-[#0E0E10] px-8 py-10 text-white lg:col-span-5 lg:px-12 lg:py-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -bottom-24 h-96 w-96 rounded-full bg-[#1649FF]/20 blur-3xl"
        />

        <div className="relative z-10">
          <ConversionLogo variant="dark" />
        </div>

        <div className="relative z-10 my-12 max-w-md">
          <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight text-white sm:text-4xl">
            Controle de entregas de SEO com rastreabilidade ponta a ponta.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-zinc-400">
            Acompanhe pautas, diagnósticos técnicos e relatórios mensais em um
            fluxo único entre squads da Conversion e pontos focais de cada
            cliente.
          </p>

          <dl className="mt-8 grid grid-cols-3 gap-4 border-t border-[#24262D] pt-6 tabular-nums">
            <div>
              <dt className="text-[11px] text-zinc-500">Clientes ativos</dt>
              <dd className="mt-1 font-display text-xl font-semibold text-white">
                25
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-zinc-500">Squads</dt>
              <dd className="mt-1 font-display text-xl font-semibold text-white">
                3
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-zinc-500">Etapas</dt>
              <dd className="mt-1 font-display text-xl font-semibold text-white">
                Auditadas
              </dd>
            </div>
          </dl>
        </div>

        <p className="relative z-10 text-xs text-zinc-500">
          Conversion · Operações &amp; Business Intelligence
        </p>
      </section>

      <main className="flex items-center justify-center px-6 py-10 sm:px-12 lg:col-span-7">
        <div className="w-full max-w-md space-y-7">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#23292E]">
              Acessar plataforma
            </h2>
            <p className="mt-1 text-xs text-[#687082]">
              Entre com suas credenciais ou utilize um perfil de acesso rápido
              abaixo.
            </p>
          </div>

          {previewReturnPath !== "/" && (
            <div className="rounded-[8px] border border-[#CDD9FF] bg-[#EEF2FF]/70 px-3.5 py-2.5 text-xs text-[#23292E]">
              Após entrar, você será redirecionado automaticamente para a tela
              solicitada.
            </div>
          )}

          {errorMessage && (
            <div className="flex items-start gap-2 rounded-[8px] border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="space-y-3.5">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1 block text-xs font-medium text-[#23292E]"
              >
                E-mail
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-10 w-full rounded-[8px] border border-[#E5E8EC] bg-white px-3 text-sm text-[#23292E] focus:border-[#1649FF] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1 block text-xs font-medium text-[#23292E]"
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
                className="h-10 w-full rounded-[8px] border border-[#E5E8EC] bg-white px-3 text-sm text-[#23292E] focus:border-[#1649FF] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || quickEmail !== null}
              className="pressable inline-flex h-10 w-full items-center justify-center gap-2 rounded-[8px] bg-[#1649FF] px-4 text-sm font-semibold text-white hover:bg-[#123CE0] disabled:opacity-55"
            >
              <span>{submitting ? "Entrando..." : "Entrar"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {demoUsers.length > 0 && (
            <div className="border-t border-[#E5E8EC] pt-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#404555]">
                  Acesso rápido de avaliação
                </span>
                <div className="inline-flex rounded-[8px] border border-[#E5E8EC] bg-[#F6F8F9] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setDemoTab("analyst")}
                    className={`rounded-[6px] px-2.5 py-1 font-medium ${
                      demoTab === "analyst"
                        ? "bg-white text-[#23292E] shadow-2xs"
                        : "text-[#687082] hover:text-[#23292E]"
                    }`}
                  >
                    Agência
                  </button>
                  <button
                    type="button"
                    onClick={() => setDemoTab("client")}
                    className={`rounded-[6px] px-2.5 py-1 font-medium ${
                      demoTab === "client"
                        ? "bg-white text-[#23292E] shadow-2xs"
                        : "text-[#687082] hover:text-[#23292E]"
                    }`}
                  >
                    Clientes ({demoUsers.filter((d) => d.role === "client").length})
                  </button>
                </div>
              </div>

              {demoTab === "analyst" ? (
                <div className="mt-3 space-y-2">
                  {analystDemos.map((demo) => (
                    <button
                      key={demo.email}
                      type="button"
                      disabled={quickEmail !== null || submitting}
                      onClick={() => void handleQuickDemo(demo)}
                      className="pressable flex w-full items-center justify-between rounded-[8px] border border-[#E5E8EC] bg-[#F9FAFB] px-3.5 py-2.5 text-left hover:border-[#1649FF] hover:bg-white"
                    >
                      <div>
                        <p className="text-xs font-semibold text-[#23292E]">
                          {demo.full_name}
                        </p>
                        <p className="text-[11px] text-[#687082]">
                          Visão completa · 25 clientes, BI e gestão operacional
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-[#1649FF]">
                        {quickEmail === demo.email ? "Entrando..." : "Acessar"}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8B93A4]" />
                    <input
                      type="search"
                      value={clientFilter}
                      onChange={(e) => setClientFilter(e.target.value)}
                      placeholder="Buscar empresa cliente..."
                      className="h-8.5 w-full rounded-[8px] border border-[#E5E8EC] bg-white pr-3 pl-8.5 text-xs text-[#23292E] placeholder:text-[#8B93A4] focus:border-[#1649FF] focus:outline-none"
                    />
                  </div>

                  <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                    {filteredClients.map((demo) => (
                      <button
                        key={demo.email}
                        type="button"
                        disabled={quickEmail !== null || submitting}
                        onClick={() => void handleQuickDemo(demo)}
                        className="pressable flex w-full items-center justify-between rounded-[8px] border border-[#E5E8EC] bg-white px-3 py-2 text-left hover:border-[#1649FF] hover:bg-[#F9FAFB]"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="truncate text-xs font-medium text-[#23292E]">
                            {demo.client_name || demo.full_name}
                          </p>
                          <p className="truncate text-[11px] text-[#8B93A4]">
                            {demo.email}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-medium text-[#1649FF]">
                          {quickEmail === demo.email ? "..." : "Portal"}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-white">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#E5E8EC] border-t-[#1649FF]" />
        </div>
      }
    >
      <LoginScreen />
    </Suspense>
  );
}
