import type { Metadata } from "next";
import { Wallet } from "lucide-react";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Earnings" };

// TODO(api): GET /api/v1/worker/earnings — read-only view of payroll_records for this worker.
export default function Page() {
  return (
    <>
      <PageHeader eyebrow="Worker Dashboard" title="Earnings" description="Your pay per job, calculated from locked quote inputs." />
      <Card>
        <EmptyState icon={Wallet} title="No earnings recorded yet" description="Earnings appear once a job you worked on passes QA. Amounts come from the backend payroll engine, never the browser." />
      </Card>
    </>
  );
}
