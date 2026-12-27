import type { Metadata } from "next";
import { SubmittedView } from "@/app/(worker)/worker/_components/submitted-view";

export const metadata: Metadata = { title: "Submitted Tasks" };

export default function SubmittedPage() {
  return <SubmittedView />;
}
