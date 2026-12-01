import type { Metadata } from "next";
import { BookOpen } from "lucide-react";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Matter Glossary" };

// TODO(api): GET /api/v1/worker/orders/{id}/glossary — glossary_terms for assigned orders only.
export default function Page() {
  return (
    <>
      <PageHeader eyebrow="Worker Dashboard" title="Matter Glossary" description="Case-specific names and terms used by editor autocomplete." />
      <Card>
        <EmptyState icon={BookOpen} title="Open an assignment to see its glossary" description="Each order has its own glossary of names, places and legal terms. It also feeds autocomplete in the transcript editor." />
      </Card>
    </>
  );
}
