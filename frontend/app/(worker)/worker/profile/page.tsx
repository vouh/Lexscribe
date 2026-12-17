import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { WorkerProfilePanel } from "@/features/worker/worker-data-panels";

export const metadata: Metadata = { title: "Qualifications & CSR" };

export default function Page() {
  return (
    <>
      <PageHeader eyebrow="Worker Dashboard" title="Qualifications & CSR" description="Skills, certifications and clearance that decide which jobs you can receive." />
      <WorkerProfilePanel />
    </>
  );
}
