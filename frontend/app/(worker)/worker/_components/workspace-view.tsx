"use client";

import { useSearchParams } from "next/navigation";
import { WorkNotes } from "@/components/production/document-files";
import { LoadingCard } from "@/components/ui/states";
import { EditorWorkspace } from "@/features/editor/editor-workspace";
import { workApi } from "@/lib/api/work";
import { useResource } from "@/lib/api/use-resource";
import { DocumentWork } from "./document-work";

/** Recordings open in the transcript editor. Documents are corrected in the file itself. */
export function WorkspaceView() {
  const taskId = useSearchParams().get("assignment");
  return taskId ? <Task key={taskId} taskId={taskId} /> : <EditorWorkspace />;
}

function Task({ taskId }: { taskId: string }) {
  const { data, error } = useResource(() => workApi.brief(taskId), [taskId]);
  if (!data && !error) return <LoadingCard rows={8} />;
  if (data?.document_work) return <DocumentWork taskId={taskId} initial={data} />;
  // The editor explains its own access problems, so a missing brief never blocks the work.
  return <>{data && <div className="mb-4 space-y-3 empty:hidden"><WorkNotes brief={data} /></div>}<EditorWorkspace /></>;
}
