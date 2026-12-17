import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { WorkerEarningsPanel } from "@/features/worker/worker-data-panels";

export const metadata: Metadata = { title: "Earnings" };

export default function Page() {
  return (
    <>
      <PageHeader eyebrow="Worker Dashboard" title="Earnings" description="Your pay per job, calculated from locked quote inputs." />
      <WorkerEarningsPanel />
    </>
  );
}
