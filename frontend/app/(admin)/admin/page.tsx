import type { Metadata } from "next";
import { Activity } from "lucide-react";
import { PageHeader } from "@/components/ui/primitives";
import { AdminOrderBoard } from "@/features/admin/order-board";
import { AdminOperationsOverview } from "@/features/admin/operations-overview";
import { AdminOpsControlCenter } from "@/features/admin/ops-control-center";

export const metadata: Metadata = { title: "Admin Overview" };
export const instant = false;

export default function AdminOverviewPage() {
  return <>
    <PageHeader eyebrow="Admin Dashboard" title="Operations overview" description="Live order routing, review queues, SLA risks, and finance controls." />
    <div className="mb-5 flex items-start gap-3 rounded-xl border border-info/20 bg-info-tint/60 px-4 py-3 text-sm leading-6 text-navy-soft"><Activity className="mt-1 size-4 shrink-0 text-info" /><p><strong className="text-navy">Live service data:</strong> actions submit to the operations API. Changes are shown only after the service confirms them and should be recorded in the audit log.</p></div>
    <AdminOperationsOverview />
    <div className="mt-6"><AdminOrderBoard /></div>
    <div className="mt-6"><AdminOpsControlCenter /></div>
  </>;
}
