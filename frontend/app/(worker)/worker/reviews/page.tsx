import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { ReviewsView } from "@/app/(worker)/worker/_components/reviews-view";

export const metadata: Metadata = { title: "My Reviews" };

// Data: GET /api/v1/worker/qa-reviews — proofreader reviews of this worker's transcripts + quality score.
export default function Page() {
  return (
    <>
      <PageHeader
        eyebrow="Worker Dashboard"
        title="My Reviews"
        description="How proofreaders scored the transcripts you submitted, and what to fix next time."
      />
      <ReviewsView />
    </>
  );
}
