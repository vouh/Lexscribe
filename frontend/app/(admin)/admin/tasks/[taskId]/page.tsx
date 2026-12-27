import { redirect } from "next/navigation";

export default async function AdminProofreadingReviewPage({ params }: PageProps<"/admin/tasks/[taskId]">) {
  const { taskId } = await params;
  redirect(`/admin/qa/${taskId}`);
}
