import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { EditorWorkspace } from "@/features/editor/editor-workspace";

export const metadata: Metadata = { title: "Transcript Editor" };

export default async function WorkspacePage({ searchParams }: { searchParams: Promise<{ assignment?: string | string[] }> }) {
  const params = await searchParams;
  const assignmentId = typeof params.assignment === "string" ? params.assignment : "";
  return (
    <>
      <PageHeader
        eyebrow="Worker Dashboard"
        title="Transcript Editor"
        description="Verify the AI draft against the audio, correct it, tag sensitive data and submit to QA."
      />
      {assignmentId ? <EditorWorkspace assignmentId={assignmentId} /> : <p className="rounded-card border border-line bg-white p-6 text-sm text-muted">Open an active assignment from your job queue to load its editor.</p>}
    </>
  );
}
