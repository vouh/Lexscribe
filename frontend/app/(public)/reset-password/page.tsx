import type { Metadata } from "next";
import { PasswordResetCompletionForm } from "@/features/public/public-flows";

export const metadata: Metadata = { title: "Reset Password", robots: { index: false, follow: false } };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";
  return <main className="min-h-[calc(100vh-220px)] bg-bg text-navy-soft"><section className="mx-auto max-w-2xl px-6 pb-4 pt-12 text-center sm:pt-16 lg:px-10"><p className="eyebrow">Account recovery</p><p className="mt-3 text-base leading-7 text-muted">Set a new password to regain access to your workspace.</p></section><PasswordResetCompletionForm token={token} /></main>;
}
