"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { analyticsApi, type WorkingMonth } from "@/lib/api/analytics";
import { useResource } from "@/lib/api/use-resource";
import { ALL_TIME, periodQuery, PeriodFilter, type Period } from "../../_components/period-filter";

const Context = createContext<{ period: Period; setPeriod: (value: Period) => void; query: string; months: WorkingMonth[]; reloadMonths: () => void } | null>(null);

export function FinancePeriodProvider({ children }: { children: ReactNode }) {
  const [period, setPeriod] = useState(ALL_TIME);
  const { data, reload } = useResource(analyticsApi.months);
  return <Context.Provider value={{ period, setPeriod, query: periodQuery(period), months: data ?? [], reloadMonths: reload }}>{children}</Context.Provider>;
}

export function useFinancePeriod() {
  const context = useContext(Context);
  if (!context) throw new Error("Finance period provider is missing");
  return context;
}

export function FinancePeriodFilter() {
  const { period, setPeriod, months } = useFinancePeriod();
  return <PeriodFilter value={period} onChange={setPeriod} months={months} />;
}
