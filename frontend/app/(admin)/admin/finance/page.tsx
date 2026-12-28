"use client";

import { PageTabs } from "@/components/ui/page-tabs";
import { FinanceOverview } from "./_components/finance-overview";
import { MarginsView } from "./_components/margins-view";
import { PayrollView } from "./_components/payroll-view";
import { PricingView } from "./_components/pricing-view";
import { WalletsView } from "./_components/wallets-view";
import { InvoicesView } from "./_components/invoices-view";
import { StripeLogView } from "./_components/stripe-log-view";

const TABS = [
  { key: "overview", label: "Overview", View: FinanceOverview },
  { key: "payments", label: "Orders & margins", View: MarginsView },
  { key: "invoices", label: "Invoices", View: InvoicesView },
  { key: "stripe", label: "Stripe log", View: StripeLogView },
  { key: "payroll", label: "Payroll", View: PayrollView },
  { key: "payouts", label: "Payouts", View: WalletsView },
  { key: "pricing", label: "Pricing", View: PricingView },
];

export default function FinancePage() {
  return <PageTabs label="Finance sections" tabs={TABS} />;
}
