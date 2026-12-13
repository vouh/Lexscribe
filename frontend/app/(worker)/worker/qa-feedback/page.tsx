import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { QaFeedbackView } from "@/app/(worker)/worker/_components/qa-feedback-view";

export const metadata: Metadata = { title: "QA Feedback" };

// Data: GET /api/v1/worker/qa-reviews — reviews of this worker's assignments + quality index.
export default function Page() {
  return (
    <>
      <PageHeader eyebrow="Worker Dashboard" title="QA Feedback" description="Proofreader reviews, error categories and scores for your submitted transcripts." />
      <QaFeedbackView />
    </>
  );
}
