import type { Metadata } from "next";
import { FormatDetail } from "@/components/public/info-pages";

export const metadata: Metadata = { title: "Texas UFM" };

export default function Page() {
  return <FormatDetail slug="texas-ufm" />;
}
