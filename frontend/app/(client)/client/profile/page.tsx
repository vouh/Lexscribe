import type { Metadata } from "next";
import { ClientProfileForm } from "@/features/client/client-profile-form";

export const metadata: Metadata = { title: "Profile & Billing" };

export default function ClientProfilePage() {
  return <ClientProfileForm />;
}
