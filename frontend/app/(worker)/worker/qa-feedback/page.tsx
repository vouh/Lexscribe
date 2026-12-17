import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { WorkerQaFeedbackPanel } from "@/features/worker/worker-data-panels";

export const metadata: Metadata = { title: "QA Feedback" };

export default function Page() {
  return (
    <>
      <PageHeader eyebrow="Worker Dashboard" title="QA Feedback" description="Proofreader reviews, error categories and scores for your submitted transcripts." />
      <WorkerQaFeedbackPanel />
    </>
  );
}
