"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Inbox,
  Layers,
  LogOut,
  Menu,
  Search,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { getInitials } from "@/lib/labels";
import type { WorkspaceView } from "@/lib/types";
import { formatRefDateForUrl } from "@/lib/url-state";
import { ConversionLogo } from "./ConversionLogo";
import { DemoCapsule } from "./DemoCapsule";

interface AppShellProps {
  activeView?: WorkspaceView;
  onSelectView?: (view: WorkspaceView) => void;
  actionCount?: number;
  onOpenCommandPalette?: () => void;
  onOpenNewDelivery?: () => void;
  children: React.ReactNode;
}

export function AppShell({
  activeView,
  onSelectView,
  actionCount = 0,
  onOpenCommandPalette,
  onOpenNewDelivery,
  children,
}: AppShellProps) {
  const router = useRouter();
  const { user, logout, referenceMode, referenceDate } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (!user) {
    return null;
  }

  const isAnalyst = user.role === "analyst";

  const navItems: Array<{
    key: WorkspaceView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    {
      key: "deliveries",
      label: isAnalyst ? "Entregas" : "Minhas Entregas",
      icon: Layers,
    },
    {
      key: "inbox",
      label: isAnalyst ? "Fila de Ação" : "Para Aprovar",
      icon: Inbox,
      badge: actionCount > 0 ? actionCount : undefined,
    },
    {
      key: "insights",
      label: isAnalyst ? "Indicadores & BI" : "Resumo da Conta",
      icon: BarChart3,
    },
  ];

  const handleNavClick = (view: WorkspaceView) => {
    setMobileMenuOpen(false);
    if (onSelectView) {
      onSelectView(view);
      return;
    }
    const params = new URLSearchParams();
    if (view !== "deliveries") {
      params.set("view", view);
    }
    const refParam = formatRefDateForUrl(referenceMode, referenceDate);
    if (refParam) {
      params.set("ref_date", refParam);
    }
    const qs = params.toString();
    router.push(qs ? `/?${qs}` : "/");
  };

  const handleLogout = () => {
    setMobileMenuOpen(false);
    logout();
    router.replace("/login");
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between bg-[#0E0E10] text-[#F3F4F6]">
      <div className="px-3.5 pt-5">
        <div className="flex items-center justify-between px-1.5">
          <Link
            href="/"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-md focus-visible:outline-white"
          >
            <ConversionLogo variant="dark" />
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-md p-1 text-zinc-400 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Fechar menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-2 px-1.5">
          <p className="truncate text-[12px] font-medium text-zinc-400">
            {isAnalyst
              ? "Operações SEO"
              : user.client_name || "Portal do Cliente"}
          </p>
        </div>

        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenCommandPalette();
            }}
            className="pressable mt-4 flex w-full items-center justify-between rounded-[8px] border border-[#24262D] bg-[#17181C] px-3 py-2 text-left text-xs text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
              <span>Buscar ou ir para...</span>
            </span>
            <kbd className="rounded border border-zinc-700/80 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-400">
              ⌘K
            </kbd>
          </button>
        )}

        <nav className="mt-5 space-y-1" aria-label="Navegação principal">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleNavClick(item.key)}
                className={`pressable flex w-full items-center justify-between rounded-[8px] px-3 py-2 text-[13px] font-medium ${
                  isActive
                    ? "bg-[#1649FF] text-white"
                    : "text-zinc-400 hover:bg-[#17181C] hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                      isActive
                        ? "bg-white/20 text-white"
                        : "bg-zinc-800 text-zinc-200"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-[#24262D] p-3.5">
        <div className="flex items-center justify-between gap-2 rounded-[8px] px-1.5 py-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#17181C] text-[11px] font-semibold text-zinc-200 ring-1 ring-zinc-700">
              {getInitials(user.client_name || user.full_name)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-zinc-100">
                {user.full_name}
              </p>
              <p className="truncate text-[11px] text-zinc-500">
                {isAnalyst ? "Agência Conversion" : "Acesso Cliente"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Encerrar sessão"
            aria-label="Encerrar sessão"
            className="pressable rounded-md p-1.5 text-zinc-400 hover:bg-[#17181C] hover:text-rose-400"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F6F8F9] text-[#404555]">
      <aside className="hidden w-[236px] shrink-0 lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block">
        {renderSidebarContent()}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="drawer-backdrop fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-[256px] max-w-[82vw]">
            {renderSidebarContent()}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-[236px]">
        <header className="sticky top-0 z-20 flex h-13 items-center justify-between border-b border-[#E5E8EC] bg-white/95 px-4 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md p-1.5 text-[#23292E] hover:bg-slate-100"
              aria-label="Abrir navegação"
            >
              <Menu className="h-5 w-5" />
            </button>
            <ConversionLogo variant="light" />
          </div>
          <div className="flex items-center gap-2">
            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                className="rounded-md border border-[#E5E8EC] p-1.5 text-[#404555] hover:bg-slate-50"
                aria-label="Buscar entregas"
              >
                <Search className="h-4 w-4" />
              </button>
            )}
            {isAnalyst && onOpenNewDelivery && (
              <button
                type="button"
                onClick={onOpenNewDelivery}
                className="rounded-[6px] bg-[#1649FF] px-2.5 py-1.5 text-xs font-semibold text-white"
              >
                Nova
              </button>
            )}
          </div>
        </header>

        <div className="flex-1">{children}</div>
      </div>

      <DemoCapsule />
    </div>
  );
}
