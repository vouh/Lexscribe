import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { QueueView } from "@/app/(worker)/worker/_components/queue-view";

export const metadata: Metadata = { title: "Job Queue" };

// Data: GET /api/v1/worker/assignments — scoped to the worker; accept checks eligibility, clearance and CSR.
export default function JobQueuePage() {
  return (
    <>
      <PageHeader
        eyebrow="Worker Dashboard"
        title="Job Queue"
        description="Offers and active assignments matched to your qualifications and clearance."
      />
      <QueueView />
    </>
  );
}
