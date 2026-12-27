import type { Metadata } from "next";
import { MemberSupport } from "@/components/support/support-chat";

export const metadata: Metadata = { title: "Support" };
export default function SupportPage() { return <MemberSupport audience="client" />; }
