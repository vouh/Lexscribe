import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { LeaderboardView } from "@/app/(worker)/worker/_components/leaderboard-view";

export const metadata: Metadata = { title: "Leaderboard" };

export default function LeaderboardPage() {
  return (
    <>
      <PageHeader
        eyebrow="Worker Dashboard"
        title="Leaderboard"
        description="Composite rank from assessment scores (40%) and QA quality index (60%)."
      />
      <LeaderboardView />
    </>
  );
}
