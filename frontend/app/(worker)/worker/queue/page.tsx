import type { Metadata } from "next";
import { Card, CardTitle, PageHeader } from "@/components/ui/primitives";
import { AssignmentsTable } from "@/features/worker/assignments-table";
import { assignments } from "@/lib/mock/worker";

export const metadata: Metadata = { title: "Job Queue" };

// TODO(api): GET /api/v1/worker/assignments — scoped to the worker's clearance and CSR eligibility.
export default function JobQueuePage() {
  return (
    <>
      <PageHeader
        eyebrow="Worker Dashboard"
        title="Job Queue"
        description="Offers and active assignments matched to your qualifications and clearance."
      />
      <Card>
        <CardTitle>All Assignments</CardTitle>
        <AssignmentsTable rows={assignments} />
      </Card>
    </>
  );
}
