import type { Metadata } from "next";
import { OverviewView } from "@/app/(worker)/worker/_components/overview-view";

export const metadata: Metadata = { title: "Expert Overview" };

// Data: GET /api/v1/worker/overview
export default function WorkerOverviewPage() {
  return <OverviewView />;
}
