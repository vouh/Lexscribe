"use client";

import { PageTabs } from "@/components/ui/page-tabs";
import { MarginsView } from "./_components/margins-view";
import { PayrollView } from "./_components/payroll-view";
import { PricingView } from "./_components/pricing-view";
import { WalletsView } from "./_components/wallets-view";

const TABS = [
  { key: "payments", label: "Payments", View: MarginsView },
  { key: "payroll", label: "Payroll", View: PayrollView },
  { key: "payouts", label: "Payouts", View: WalletsView },
  { key: "pricing", label: "Pricing", View: PricingView },
];

export default function FinancePage() {
  return <PageTabs label="Finance sections" tabs={TABS} />;
}
