import type { Metadata } from "next";
import { WorkflowDetail } from "@/components/public/info-pages";

export const metadata: Metadata = { title: "Legal Transcription & Review" };

export default function Page() {
  return <WorkflowDetail index={1} />;
}
