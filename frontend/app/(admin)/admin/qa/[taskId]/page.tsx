import type { Metadata } from "next";
import { QaTaskReview } from "@/components/admin/qa-task-review";

export const metadata: Metadata = { title: "QA Analysis" };

export default async function QaTaskReviewPage({ params }: { params: Promise<{ taskId: string }> }) {
  const { taskId } = await params;
  return <QaTaskReview taskId={taskId} />;
}
