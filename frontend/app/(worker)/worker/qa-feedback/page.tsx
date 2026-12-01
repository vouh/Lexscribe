import type { Metadata } from "next";
import { MessageSquareText } from "lucide-react";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "QA Feedback" };

// TODO(api): GET /api/v1/worker/qa-reviews — qa_reviews joined to the worker's assignments.
export default function Page() {
  return (
    <>
      <PageHeader eyebrow="Worker Dashboard" title="QA Feedback" description="Proofreader reviews, error categories and scores for your submitted transcripts." />
      <Card>
        <EmptyState icon={MessageSquareText} title="No QA reviews yet" description="When a proofreader reviews one of your transcripts, the score and error categories appear here." />
      </Card>
    </>
  );
}
