import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpenCheck, ClipboardCheck, Shield } from "lucide-react";

export const metadata: Metadata = { title: "About LexScribe", description: "Learn about LexScribe's approach to legal transcription, careful review, and consistent transcript workflows." };

const commitments = [
  { title: "The person stays responsible", text: "AI-assisted drafts can support the work, but a person verifies the transcript before delivery.", icon: ClipboardCheck },
  { title: "The format is part of the process", text: "Texas UFM, Federal, and Plain Verbatim each have different requirements. Intake captures the matter and format before work begins.", icon: BookOpenCheck },
  { title: "Sensitive data is handled deliberately", text: "Tagging, review, and authorized redaction are distinct steps. The complete record is preserved separately from any redacted copy.", icon: Shield },
];

export default function AboutPage() {
  return <main className="bg-white text-navy-soft"><section className="mx-auto max-w-[1120px] px-6 pb-14 pt-12 sm:pb-20 sm:pt-16 lg:px-10"><p className="eyebrow">About LexScribe</p><h1 className="mt-3 max-w-3xl font-display text-4xl font-bold leading-tight tracking-tight text-navy sm:text-5xl">A careful process for a record that matters.</h1><p className="mt-5 max-w-2xl text-base leading-8 text-muted">LexScribe is a legal transcription and proofreading platform focused on Texas workflows. It brings matter intake, transcript preparation, human review, and delivery into one coordinated service.</p></section><section className="bg-[#fffdfa] px-6 py-14 sm:py-18 lg:px-10"><div className="mx-auto grid max-w-[1120px] gap-5 md:grid-cols-3">{commitments.map(({ title, text, icon: Icon }) => <article key={title} className="rounded-[20px] bg-white p-6 shadow-card"><span className="grid size-12 place-items-center rounded-[15px] bg-cream text-navy"><Icon className="size-6" /></span><h2 className="mt-5 font-display text-xl font-bold text-navy">{title}</h2><p className="mt-3 text-sm leading-7 text-muted">{text}</p></article>)}</div></section><section className="mx-auto max-w-[1120px] px-6 py-16 lg:px-10"><div className="rounded-[20px] bg-navy p-7 text-white sm:p-10"><p className="text-xs font-bold uppercase tracking-[0.12em] text-[#ffd58b]">Built for your workflow</p><h2 className="mt-3 font-display text-3xl font-bold sm:text-4xl">Start with the proceeding. We’ll capture the requirements.</h2><p className="mt-4 max-w-2xl text-sm leading-7 text-[#e1e1ef]">The order intake gathers transcript type, certification, case type, source audio, and delivery preferences to shape the work from the beginning.</p><Link href="/client/new-order" className="mt-6 inline-flex items-center gap-2 rounded-btn bg-amber px-5 py-3 text-sm font-bold text-navy hover:bg-amber-hover">Start an order <ArrowRight className="size-4" /></Link></div></section></main>;
}
