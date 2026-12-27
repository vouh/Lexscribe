import type { Metadata } from "next";
import { WorkflowDetail } from "@/components/public/info-pages";

export const metadata: Metadata = { title: "Upload Confidential Media" };

export default function Page() {
  return <WorkflowDetail index={0} />;
}
