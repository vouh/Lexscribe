import type { Metadata } from "next";
import { Suspense } from "react";
import { EditorWorkspace } from "@/features/editor/editor-workspace";
import { LoadingCard } from "@/components/ui/states";

export const metadata: Metadata = { title: "Transcript Editor" };

// Data: GET /api/v1/worker/assignments/{id}/workspace (?assignment=<id>). Suspense: reads search params.
export default function WorkspacePage() {
  return (
    <>
      <Suspense fallback={<LoadingCard rows={8} />}>
        <EditorWorkspace />
      </Suspense>
    </>
  );
}
