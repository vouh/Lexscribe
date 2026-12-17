import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { WorkerOverview } from "@/features/worker/worker-overview";

export const metadata: Metadata = { title: "Worker Overview" };

export default function WorkerOverviewPage() {
  return <><PageHeader eyebrow="Worker Dashboard" title="Overview" description="Your eligible assignments, transcript work, QA feedback, and earnings." /><WorkerOverview /></>;
}
