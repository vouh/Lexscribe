import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { AssessmentsView } from "@/app/(worker)/worker/_components/assessments-view";

export const metadata: Metadata = { title: "Assessments" };

export default function AssessmentsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Worker Dashboard"
        title="Assessments"
        description="Onboarding and 15-minute pre-shift tests that gate job acceptance."
      />
      <AssessmentsView />
    </>
  );
}
