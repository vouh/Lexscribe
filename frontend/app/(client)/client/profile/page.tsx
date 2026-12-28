import type { Metadata } from "next";
import { AccountProfileView } from "@/components/account/account-profile";

export const metadata: Metadata = { title: "My Profile" };

export default function ProfilePage() {
  return <AccountProfileView dashboardHref="/client" />;
}
