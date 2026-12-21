import type { Metadata } from "next";
import { WorkHistoryView } from "@/app/(worker)/worker/_components/work-history-view";

export const metadata: Metadata = { title: "Work History" };

export default function WorkHistoryPage() {
  return (
    <>
      <WorkHistoryView />
    </>
  );
}
