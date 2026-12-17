import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { WorkerGlossaryPanel } from "@/features/worker/worker-data-panels";

export const metadata: Metadata = { title: "Matter Glossary" };

export default async function Page({ searchParams }: { searchParams: Promise<{ assignment?: string | string[] }> }) {
  const params = await searchParams;
  const assignmentId = typeof params.assignment === "string" ? params.assignment : "";
  return (
    <>
      <PageHeader eyebrow="Worker Dashboard" title="Matter Glossary" description="Case-specific names and terms used by editor autocomplete." />
      <WorkerGlossaryPanel assignmentId={assignmentId} />
    </>
  );
}
