import type { Metadata } from "next";
import { TaskDetailView } from "@/app/(worker)/worker/_components/task-detail-view";

export const metadata: Metadata = { title: "Task Details" };

export default async function TaskDetailsPage({ params }: PageProps<"/worker/tasks/[taskId]">) {
  const { taskId } = await params;
  return <TaskDetailView taskId={taskId} />;
}
