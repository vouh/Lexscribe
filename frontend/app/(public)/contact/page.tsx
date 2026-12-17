import type { Metadata } from "next";
import { PublicEnquiryForm } from "@/features/public/public-flows";

export const metadata: Metadata = {
  title: "Contact LexScribe",
  description: "Ask about legal transcription, proofreading, turnaround, and custom-volume work.",
};

export default function ContactPage() {
  return <main className="min-h-[calc(100vh-220px)] bg-white text-navy-soft">
    <section className="mx-auto max-w-3xl px-6 pb-4 pt-12 text-center sm:pt-16 lg:px-10">
      <p className="eyebrow">Enquiries</p>
      <h1 className="mt-3 font-display text-4xl font-bold tracking-tight text-navy sm:text-5xl">Talk with our team</h1>
      <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-muted">Ask about a service, custom volume, or the right transcript format. Please leave confidential matter details and recordings out of this form.</p>
    </section>
    <PublicEnquiryForm />
  </main>;
}
