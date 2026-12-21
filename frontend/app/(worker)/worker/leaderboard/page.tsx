import type { Metadata } from "next";
import { LeaderboardView } from "@/app/(worker)/worker/_components/leaderboard-view";

export const metadata: Metadata = { title: "Leaderboard" };

export default function LeaderboardPage() {
  return (
    <>
      <LeaderboardView />
    </>
  );
}
