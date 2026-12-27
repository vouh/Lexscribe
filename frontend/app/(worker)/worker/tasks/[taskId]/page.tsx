import type { Metadata } from "next";
import { Suspense } from "react";
import { TaskDetailView } from "@/app/(worker)/worker/_components/task-detail-view";
import { LoadingCard } from "@/components/ui/states";

export const metadata: Metadata = { title: "Task Details" };

export default function TaskDetailsPage({ params }: PageProps<"/worker/tasks/[taskId]">) {
  return (
    <Suspense fallback={<LoadingCard rows={5} />}>
      <TaskDetails params={params} />
    </Suspense>
  );
}

async function TaskDetails({ params }: { params: PageProps<"/worker/tasks/[taskId]">["params"] }) {
  const { taskId } = await params;
  return <TaskDetailView taskId={taskId} />;
}
