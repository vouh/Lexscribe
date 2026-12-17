import type { Metadata } from "next";
import { PublicSignInForm } from "@/features/public/public-flows";

export const metadata: Metadata = { title: "Staff and Admin Sign In", description: "Secure sign-in for LexScribe staff and administrators." };

export default function StaffLoginPage() {
  return <main className="min-h-[calc(100vh-220px)] bg-bg text-navy-soft"><PublicSignInForm audience="staff" /></main>;
}
