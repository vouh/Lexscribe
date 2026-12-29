"use client";

import { AnalyticsBoard } from "../../_components/analytics-board";
import { useFinancePeriod } from "./finance-period";

export function FinanceAnalytics() {
  const { query } = useFinancePeriod();
  return <AnalyticsBoard area="finance" query={query} />;
}
