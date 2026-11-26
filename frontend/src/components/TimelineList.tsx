"use client";

import React from "react";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Database,
  History,
  MessageSquareWarning,
  PlusCircle,
  Send,
  UserCheck,
  XCircle,
} from "lucide-react";
import {
  EVENT_TYPE_LABELS,
  formatDateTimePtBr,
  STATUS_BADGE_CLASSES,
  STATUS_LABELS,
} from "@/lib/labels";
import type { DeliveryEventItem } from "@/lib/types";

interface TimelineListProps {
  events: DeliveryEventItem[];
}

function getEventVisual(eventType: string) {
  switch (eventType) {
    case "planning_approved":
    case "final_approved":
      return {
        icon: CheckCircle2,
        ringClass: "bg-emerald-50 text-emerald-600 ring-emerald-200",
      };
    case "planning_changes_requested":
    case "final_changes_requested":
      return {
        icon: MessageSquareWarning,
        ringClass: "bg-amber-50 text-amber-600 ring-amber-200",
      };
    case "submitted_for_approval":
      return {
        icon: Send,
        ringClass: "bg-indigo-50 text-indigo-600 ring-indigo-200",
      };
    case "reassigned":
      return {
        icon: UserCheck,
        ringClass: "bg-sky-50 text-sky-600 ring-sky-200",
      };
    case "due_date_updated":
      return {
        icon: CalendarClock,
        ringClass: "bg-violet-50 text-violet-600 ring-violet-200",
      };
    case "cancelled":
      return {
        icon: XCircle,
        ringClass: "bg-slate-100 text-slate-500 ring-slate-200",
      };
    case "created":
      return {
        icon: PlusCircle,
        ringClass: "bg-indigo-50 text-indigo-600 ring-indigo-200",
      };
    case "imported":
      return {
        icon: Database,
        ringClass: "bg-slate-100 text-slate-600 ring-slate-200",
      };
    default:
      return {
        icon: History,
        ringClass: "bg-slate-100 text-slate-600 ring-slate-200",
      };
  }
}

export function TimelineList({ events }: TimelineListProps) {
  if (!events || events.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center">
        <p className="text-xs font-medium text-slate-500">
          Nenhum evento registrado para esta entrega até o momento.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Linha do Tempo & Trilha de Auditoria
          </h3>
          <p className="text-xs text-slate-500">
            Registro cronológico de eventos, transições de status, aprovações e revisões ({events.length})
          </p>
        </div>
      </div>

      <ol className="relative ml-3 border-l border-slate-200 space-y-5">
        {events.map((ev) => {
          const visual = getEventVisual(ev.event_type);
          const IconComponent = visual.icon;

          return (
            <li key={ev.id} className="ml-6">
              <span
                className={`absolute -left-3.5 flex h-7 w-7 items-center justify-center rounded-full ring-4 ring-white ${visual.ringClass}`}
              >
                <IconComponent className="h-3.5 w-3.5" />
              </span>

              <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    {EVENT_TYPE_LABELS[ev.event_type] || ev.event_type}
                  </span>
                  <time className="text-[11px] font-medium text-slate-500 tabular-nums">
                    {formatDateTimePtBr(ev.created_at)}
                  </time>
                </div>

                <p className="mt-0.5 text-[11px] text-slate-600">
                  Responsável pela ação:{" "}
                  <strong className="font-semibold text-slate-800">
                    {ev.actor_label}
                  </strong>
                </p>

                {(ev.from_status || ev.to_status) && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                    {ev.from_status && (
                      <span
                        className={`rounded px-1.5 py-0.5 font-semibold ${
                          STATUS_BADGE_CLASSES[ev.from_status] ||
                          "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {STATUS_LABELS[ev.from_status] || ev.from_status}
                      </span>
                    )}
                    {ev.from_status && ev.to_status && (
                      <ArrowRight className="h-3 w-3 text-slate-400" />
                    )}
                    {ev.to_status && (
                      <span
                        className={`rounded px-1.5 py-0.5 font-semibold ${
                          STATUS_BADGE_CLASSES[ev.to_status] ||
                          "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {STATUS_LABELS[ev.to_status] || ev.to_status}
                      </span>
                    )}
                  </div>
                )}

                {ev.comment && (
                  <p className="mt-2 rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs leading-relaxed text-slate-700">
                    {ev.comment}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
