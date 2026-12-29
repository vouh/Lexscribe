"use client";

import { PageTabs } from "@/components/ui/page-tabs";
import { redirect, useSearchParams } from "next/navigation";
import { AwaitingCollection, ClientPayments, FinanceOverview } from "./_components/finance-overview";
import { MarginsView } from "./_components/margins-view";
import { PayrollView } from "./_components/payroll-view";
import { InvoicesView } from "./_components/invoices-view";
import { CalendarView } from "./_components/calendar-view";
import { FinanceAnalytics } from "./_components/finance-analytics";
import { FinancePeriodFilter, FinancePeriodProvider } from "./_components/finance-period";

const TABS = [
  { key: "overview", label: "Overview", View: FinanceOverview, InlineView: FinanceOverview },
  { key: "analytics", label: "Analytics", View: FinanceAnalytics },
  { key: "calendar", label: "Calendar", View: CalendarView },
  { key: "payments", label: "Orders & margins", View: MarginsView },
  { key: "invoices", label: "Invoices", View: InvoicesView },
  { key: "payroll", label: "Payroll", View: PayrollView },
  { key: "awaiting", label: "Awaiting collection", View: AwaitingCollection, InlineView: AwaitingCollection },
  { key: "client-payments", label: "Client payments", View: ClientPayments, InlineView: ClientPayments },
];

export default function FinancePage() {
  const tab = useSearchParams().get("tab");
  if (tab === "pricing") redirect("/admin/transcription-engine/client-price");
  if (tab === "worker-payments" || tab === "payouts") redirect("/admin/finance?tab=payroll&view=payments");
  return <FinancePeriodProvider><PageTabs label="Finance sections" tabs={TABS} aside={tab === "calendar" ? <></> : <FinancePeriodFilter />} /></FinancePeriodProvider>;
}
