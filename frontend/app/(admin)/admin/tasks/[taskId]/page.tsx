import type { Metadata } from "next";
import { AdminProofreadingReview } from "@/app/(admin)/admin/tasks/_components/admin-proofreading-review";

export const metadata: Metadata = { title: "Final Transcript Review" };

export default async function AdminProofreadingReviewPage({ params }: PageProps<"/admin/tasks/[taskId]">) {
  const { taskId } = await params;
  return <AdminProofreadingReview taskId={taskId} />;
}
