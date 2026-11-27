"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ArrowLeft, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DeliveryInspectorContent } from "@/components/DeliveryInspectorContent";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { DeliveryDetail, MetadataResponse } from "@/lib/types";
import {
  buildLoginRedirectUrl,
  parseRefDateParam,
  sanitizeInternalPath,
} from "@/lib/url-state";

function DeliveryDetailScreen() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    user,
    token,
    isHydrated,
    referenceDate,
    logout,
    applyReferenceParam,
  } = useAuth();

  const deliveryId = Number(params?.id);
  const rawFrom = searchParams.get("from");
  const rawRefDate = searchParams.get("ref_date");

  const [detail, setDetail] = useState<DeliveryDetail | null>(null);
  const [metadata, setMetadata] = useState<MetadataResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const currentPathWithSearch = useMemo(() => {
    const qs = searchParams.toString();
    const base = `/deliveries/${params?.id || ""}`;
    return qs ? `${base}?${qs}` : base;
  }, [params?.id, searchParams]);

  const backHref = useMemo(
    () => sanitizeInternalPath(rawFrom, user),
    [rawFrom, user]
  );

  const backLabel = useMemo(() => {
    if (backHref.includes("view=inbox")) {
      return user?.role === "client"
        ? "Voltar para aprovações"
        : "Voltar para Fila de Ação";
    }
    if (backHref.includes("view=insights")) {
      return user?.role === "client"
        ? "Voltar para Resumo da Conta"
        : "Voltar para Indicadores";
    }
    return "Voltar para entregas";
  }, [backHref, user?.role]);

  useEffect(() => {
    applyReferenceParam(parseRefDateParam(rawRefDate));
  }, [rawRefDate, applyReferenceParam]);

  useEffect(() => {
    if (isHydrated && (!user || !token)) {
      router.replace(buildLoginRedirectUrl(currentPathWithSearch));
    }
  }, [isHydrated, user, token, currentPathWithSearch, router]);

  const loadData = useCallback(async () => {
    if (!token || !Number.isFinite(deliveryId) || deliveryId <= 0) {
      setErrorMessage("Identificador de entrega inválido.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    const [detailRes, metaRes] = await Promise.all([
      api.getDeliveryById(token, deliveryId, referenceDate),
      api.getMetadata(token),
    ]);

    setLoading(false);

    if (!detailRes.ok) {
      if (detailRes.status === 401) {
        logout();
        router.replace(buildLoginRedirectUrl(currentPathWithSearch));
        return;
      }
      if (detailRes.status === 403) {
        const refSuffix =
          rawRefDate && parseRefDateParam(rawRefDate)
            ? `&ref_date=${encodeURIComponent(rawRefDate)}`
            : "";
        router.replace(`/?notice=restricted_delivery${refSuffix}`);
        return;
      }
      setErrorMessage(detailRes.error);
      return;
    }

    setDetail(detailRes.data);
    if (metaRes.ok) {
      setMetadata(metaRes.data);
    }
  }, [
    token,
    deliveryId,
    referenceDate,
    logout,
    router,
    currentPathWithSearch,
    rawRefDate,
  ]);

  useEffect(() => {
    if (isHydrated && user && token) {
      void loadData();
    }
  }, [isHydrated, user, token, loadData]);

  if (!isHydrated || !user || !token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F8F9]">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#E5E8EC] border-t-[#1649FF]" />
      </div>
    );
  }

  return (
    <AppShell activeView="deliveries">
      <main className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
        <div className="flex items-center justify-between gap-3">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#687082] hover:text-[#23292E]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {backLabel}
          </Link>

          <button
            type="button"
            onClick={() => void loadData()}
            className="pressable inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#E5E8EC] bg-white px-2.5 text-xs font-medium text-[#404555] hover:bg-[#F9FAFB]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Atualizar
          </button>
        </div>

        {loading && !detail ? (
          <div className="space-y-4 rounded-[12px] border border-[#E5E8EC] bg-white p-6">
            <div className="h-6 w-2/3 animate-pulse rounded bg-slate-100" />
            <div className="h-20 animate-pulse rounded-[10px] bg-slate-100" />
            <div className="h-44 animate-pulse rounded-[10px] bg-slate-100" />
          </div>
        ) : errorMessage ? (
          <div className="rounded-[12px] border border-rose-200 bg-rose-50 p-6">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
              <div>
                <h1 className="font-display text-sm font-semibold text-rose-900">
                  Não foi possível abrir esta entrega
                </h1>
                <p className="mt-1 text-xs text-rose-800">{errorMessage}</p>
                <Link
                  href={backHref}
                  className="mt-3 inline-flex items-center gap-1 rounded-[8px] border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100/50"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Voltar para minha carteira
                </Link>
              </div>
            </div>
          </div>
        ) : detail ? (
          <div className="rounded-[12px] border border-[#E5E8EC] bg-white p-5 sm:p-7">
            <DeliveryInspectorContent
              role={user.role}
              token={token}
              referenceDate={referenceDate}
              delivery={detail}
              metadata={metadata}
              onUpdated={(updated) => setDetail(updated)}
            />
          </div>
        ) : null}
      </main>
    </AppShell>
  );
}

export default function DeliveryDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F6F8F9]">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#E5E8EC] border-t-[#1649FF]" />
        </div>
      }
    >
      <DeliveryDetailScreen />
    </Suspense>
  );
}
