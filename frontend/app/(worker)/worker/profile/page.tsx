import type { Metadata } from "next";
import { UserRound } from "lucide-react";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Qualifications & CSR" };

// TODO(api): GET/PUT /api/v1/worker/profile — worker_profiles (verification is admin-only).
export default function Page() {
  return (
    <>
      <PageHeader eyebrow="Worker Dashboard" title="Qualifications & CSR" description="Skills, certifications and clearance that decide which jobs you can receive." />
      <Card>
        <EmptyState icon={UserRound} title="Profile not loaded" description="Your skills, certifications, Texas CSR eligibility and verification status will show here." />
      </Card>
    </>
  );
}
