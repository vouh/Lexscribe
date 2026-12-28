import type { Metadata } from "next";
import { EarningsView } from "@/app/(worker)/worker/_components/earnings-view";

export const metadata: Metadata = { title: "Earnings" };

// Data: GET /api/v1/worker/earnings — read-only view of this worker's payroll_records.
export default function Page() {
  return (
    <EarningsView />
  );
}
