"use client";

import React from "react";
import { ArrowRight } from "lucide-react";
import {
  EVENT_TYPE_LABELS,
  STATUS_LABELS,
  formatDateTimePtBr,
} from "@/lib/labels";
import type { DeliveryEventItem } from "@/lib/types";

interface TimelineListProps {
  events: DeliveryEventItem[];
}

export function TimelineList({ events }: TimelineListProps) {
  if (!events || events.length === 0) {
    return (
      <p className="py-4 text-xs text-[#8B93A4]">
        Nenhum evento registrado até o momento.
      </p>
    );
  }

  return (
    <ol className="relative space-y-4 border-l border-[#E5E8EC] pl-5">
      {events.map((ev, idx) => {
        const isLatest = idx === events.length - 1;
        return (
          <li key={ev.id} className="relative">
            <span
              className={`absolute -left-[24.5px] top-1.5 h-2 w-2 rounded-full ring-4 ring-white ${
                isLatest ? "bg-[#1649FF]" : "bg-[#CFD5DE]"
              }`}
            />

            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-xs font-medium text-[#23292E]">
                {EVENT_TYPE_LABELS[ev.event_type] || ev.event_type}
              </p>
              <time className="text-[11px] text-[#8B93A4] tabular-nums">
                {formatDateTimePtBr(ev.created_at)}
              </time>
            </div>

            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#687082]">
              <span>{ev.actor_label}</span>
              {ev.to_status && (
                <>
                  <span>·</span>
                  {ev.from_status && (
                    <>
                      <span>
                        {STATUS_LABELS[ev.from_status] || ev.from_status}
                      </span>
                      <ArrowRight className="h-2.5 w-2.5 text-[#8B93A4]" />
                    </>
                  )}
                  <span className="font-medium text-[#23292E]">
                    {STATUS_LABELS[ev.to_status] || ev.to_status}
                  </span>
                </>
              )}
            </div>

            {ev.comment && (
              <p className="mt-1.5 rounded-[8px] bg-[#F6F8F9] px-3 py-2 text-xs leading-relaxed text-[#404555]">
                {ev.comment}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
