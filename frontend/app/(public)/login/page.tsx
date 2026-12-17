import type { Metadata } from "next";
import { PublicSignInForm } from "@/features/public/public-flows";

export const metadata: Metadata = { title: "Client Sign In", description: "Sign in to your LexScribe client workspace with multi-factor verification." };

export default function LoginPage() {
  return <main className="min-h-[calc(100vh-220px)] bg-bg text-navy-soft"><PublicSignInForm /></main>;
}
