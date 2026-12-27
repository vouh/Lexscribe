import type { Metadata } from "next";
import { ProfileView } from "@/app/(worker)/worker/_components/profile-view";

export const metadata: Metadata = { title: "My Profile" };

// GS Deck profile layout on LexScribe tokens — qualifications, CSR, eligibility gates.
export default function Page() {
  return <ProfileView />;
}
