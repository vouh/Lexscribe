import { PublicLanding } from "@/components/public/public-landing";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Legal Transcription & Proofreading",
  description: "Explore Texas UFM, Federal, and Plain Verbatim transcription, compare illustrative samples, and request a quote from LexScribe Solutions.",
};

// The marketing landing uses the shared public header and footer.
export default function HomePage() {
  return <PublicLanding />;
}
