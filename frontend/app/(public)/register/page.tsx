import type { Metadata } from "next";
import { ClientRegistrationForm } from "@/features/public/public-flows";

export const metadata: Metadata = {
  title: "Create a Client Account",
  description: "Create a LexScribe client account and verify your work email.",
};

export default function RegisterPage() {
  return <main className="min-h-[calc(100vh-220px)] bg-bg text-navy-soft">
    <section className="mx-auto max-w-2xl px-6 pb-4 pt-12 text-center sm:pt-16 lg:px-10">
      <p className="eyebrow">Client access</p>
      <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-navy sm:text-5xl">Create your account</h1>
      <p className="mt-4 text-base leading-7 text-muted">Verify your work email to request and manage legal transcription orders.</p>
    </section>
    <ClientRegistrationForm />
  </main>;
}
