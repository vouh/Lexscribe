"use client";

import { CalendarDays } from "lucide-react";
import { applySiteMonth, calendarMonth, monthLabel, useSiteMonth } from "@/lib/site-month";

/** Shown only while an earlier month is open. The top bar already gives today's date. */
export function SiteMonthBar() {
  const { month, historical } = useSiteMonth();
  if (!historical) return null;
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber/40 bg-warning-tint px-4 py-2 text-xs text-warning-ink sm:px-8">
    <CalendarDays className="size-3.5" aria-hidden />
    <span className="font-semibold">{monthLabel(month)}</span>
    <span>Read-only · dated records, not a past-state snapshot</span>
    <button type="button" onClick={() => applySiteMonth(calendarMonth())} className="ml-auto font-semibold underline">Current month</button>
  </div>;
}
