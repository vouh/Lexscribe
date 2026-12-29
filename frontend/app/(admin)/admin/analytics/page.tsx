"use client";

import { useState } from "react";
import { LoadingCard } from "@/components/ui/states";
import { analyticsApi } from "@/lib/api/analytics";
import { useResource } from "@/lib/api/use-resource";
import { AnalyticsBoard } from "../_components/analytics-board";
import { currentMonth, periodQuery, PeriodFilter, workingPeriod, type Period } from "../_components/period-filter";

export default function AnalyticsPage() {
  const months = useResource(analyticsApi.months);
  const [chosen, setChosen] = useState<Period | null>(null);
  if (months.loading && !months.data) return <LoadingCard rows={8} />;
  // Opens on the working month in progress. Without one, on the last month.
  const running = currentMonth(months.data ?? []);
  const period: Period = chosen ?? (running ? workingPeriod(running) : { kind: "month", from: "", to: "" });
  return <div className="space-y-5">
    <PeriodFilter value={period} onChange={setChosen} months={months.data ?? []} />
    <AnalyticsBoard area="all" query={periodQuery(period)} />
  </div>;
}
