import type { Metadata } from "next";
import { Suspense } from "react";
import { WorkspaceView } from "@/app/(worker)/worker/_components/workspace-view";
import { LoadingCard } from "@/components/ui/states";

export const metadata: Metadata = { title: "Transcript Editor" };

// Data: GET /api/v1/worker/assignments/{id}/workspace (?assignment=<id>). Suspense: reads search params.
export default function WorkspacePage() {
  return (
    <>
      <Suspense fallback={<LoadingCard rows={8} />}>
        <WorkspaceView />
      </Suspense>
    </>
  );
}
