import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { WorkHistoryView } from "@/app/(worker)/worker/_components/work-history-view";

export const metadata: Metadata = { title: "Work History" };

export default function WorkHistoryPage() {
  return (
    <>
      <PageHeader
        eyebrow="Worker Dashboard"
        title="Work History"
        description="Your transcription assignments — accepted, in QA, returned and completed."
      />
      <WorkHistoryView />
    </>
  );
}
