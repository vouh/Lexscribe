import type { Metadata } from "next";
import { AssessmentsView } from "@/app/(worker)/worker/_components/assessments-view";

export const metadata: Metadata = { title: "Assessments" };

export default function AssessmentsPage() {
  return (
    <>
      <AssessmentsView />
    </>
  );
}
