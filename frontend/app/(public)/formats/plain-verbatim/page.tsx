import type { Metadata } from "next";
import { FormatDetail } from "@/components/public/info-pages";

export const metadata: Metadata = { title: "Plain Verbatim" };

export default function Page() {
  return <FormatDetail slug="plain-verbatim" />;
}
