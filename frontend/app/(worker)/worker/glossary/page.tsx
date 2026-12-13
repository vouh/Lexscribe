import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { GlossaryView } from "@/app/(worker)/worker/_components/glossary-view";

export const metadata: Metadata = { title: "Matter Glossary" };

// Data: GET /api/v1/worker/assignments/{id}/glossary — accepted assignments only.
export default function Page() {
  return (
    <>
      <PageHeader eyebrow="Worker Dashboard" title="Matter Glossary" description="Case-specific names and terms used by editor autocomplete." />
      <GlossaryView />
    </>
  );
}
