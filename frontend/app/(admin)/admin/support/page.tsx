import type { Metadata } from "next";
import { AdminSupport } from "@/components/support/support-chat";

export const metadata: Metadata = { title: "Support" };
export default function SupportPage() { return <AdminSupport />; }
