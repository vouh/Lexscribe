import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { WorkerQueue } from "@/features/worker/worker-queue";

export const metadata: Metadata = { title: "Job Queue" };

export default function JobQueuePage() {
  return (
    <>
      <PageHeader
        eyebrow="Worker Dashboard"
        title="Job Queue"
        description="Offers and active assignments matched to your qualifications and clearance."
      />
      <WorkerQueue />
    </>
  );
}
