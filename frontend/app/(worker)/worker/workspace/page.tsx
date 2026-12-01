import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { EditorWorkspace } from "@/features/editor/editor-workspace";

export const metadata: Metadata = { title: "Transcript Editor" };

// TODO(api): load the assignment from ?assignment=<id> (wrap in <Suspense>; cacheComponents is on).
export default function WorkspacePage() {
  return (
    <>
      <PageHeader
        eyebrow="Worker Dashboard"
        title="Transcript Editor"
        description="Verify the AI draft against the audio, correct it, tag sensitive data and submit to QA."
      />
      <EditorWorkspace />
    </>
  );
}
