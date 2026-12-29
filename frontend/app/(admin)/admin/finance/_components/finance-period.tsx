"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { ALL_TIME, periodQuery, PeriodFilter, type Period } from "../../_components/period-filter";

const Context = createContext<{ period: Period; setPeriod: (value: Period) => void; query: string } | null>(null);

export function FinancePeriodProvider({ children }: { children: ReactNode }) {
  const [period, setPeriod] = useState(ALL_TIME);
  return <Context.Provider value={{ period, setPeriod, query: periodQuery(period) }}>{children}</Context.Provider>;
}

export function useFinancePeriod() {
  const context = useContext(Context);
  if (!context) throw new Error("Finance period provider is missing");
  return context;
}

export function FinancePeriodFilter() {
  const { period, setPeriod } = useFinancePeriod();
  return <PeriodFilter value={period} onChange={setPeriod} />;
}
