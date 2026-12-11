import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ClipboardCheck, FileLock2, Fingerprint, ShieldCheck } from "lucide-react";

export const metadata: Metadata = { title: "Confidentiality & Data Handling", description: "Learn about LexScribe's planned controls for confidential recordings, transcript access, AI authorization, and redaction." };

const principles = [
  { title: "Controlled file access", body: "The intended workflow limits access to authorized people working on the assigned matter, with a record of file activity.", icon: Fingerprint },
  { title: "Secure transfer and storage", body: "Source recordings and transcript packages are intended to move through private, encrypted storage and signed access links—not ordinary email attachments.", icon: FileLock2 },
  { title: "Human review", body: "AI-assisted transcription is a draft aid. A person verifies the transcript before it is prepared for delivery.", icon: ClipboardCheck },
  { title: "Redaction by approval", body: "Sensitive data is tagged and indexed. A redacted copy is a separate derivative; the complete original is retained under controlled access.", icon: ShieldCheck },
];

export default function ConfidentialityPage() {
  return <main className="bg-white text-navy-soft">
    <section className="mx-auto max-w-[1120px] px-6 pb-14 pt-12 sm:pb-20 sm:pt-16 lg:px-10"><p className="eyebrow">Confidentiality & data handling</p><h1 className="mt-3 max-w-3xl font-display text-4xl font-bold leading-tight tracking-tight text-navy sm:text-5xl">Confidential material deserves a careful chain of custody.</h1><p className="mt-5 max-w-2xl text-base leading-8 text-muted">LexScribe’s workflow is designed for legal recordings and transcripts that require deliberate handling, limited access, and human accountability.</p></section>
    <section className="bg-[#fffdfa] px-6 py-14 sm:py-18 lg:px-10"><div className="mx-auto grid max-w-[1120px] gap-5 sm:grid-cols-2">{principles.map(({ title, body, icon: Icon }) => <article key={title} className="rounded-[20px] bg-white p-6 shadow-card sm:p-7"><span className="grid size-12 place-items-center rounded-[15px] bg-cream text-navy"><Icon className="size-6" /></span><h2 className="mt-5 font-display text-xl font-bold text-navy">{title}</h2><p className="mt-3 text-sm leading-7 text-muted">{body}</p></article>)}</div></section>
    <section className="mx-auto max-w-[1120px] px-6 py-16 lg:px-10"><div className="grid gap-8 lg:grid-cols-2"><div><p className="eyebrow">AI authorization</p><h2 className="mt-3 font-display text-3xl font-bold text-navy">Your preference belongs to each order.</h2><p className="mt-4 text-sm leading-7 text-muted">The order intake captures whether AI-assisted drafting is authorized. If it is not authorized, the planned workflow routes the work for manual transcription. External AI providers require explicit authorization and provider review.</p></div><div><p className="eyebrow">Sensitive information</p><h2 className="mt-3 font-display text-3xl font-bold text-navy">Tag first. Redact by decision.</h2><p className="mt-4 text-sm leading-7 text-muted">Sensitive information is identified for review rather than silently removed from testimony. The authorized filing party makes the final redaction decision; any redacted copy is produced separately from the retained unredacted record.</p></div></div></section>
    <section className="px-6 pb-20 lg:px-10"><div className="mx-auto flex max-w-[1120px] flex-col gap-4 rounded-[20px] bg-navy p-7 text-white sm:flex-row sm:items-center sm:justify-between sm:p-10"><div><h2 className="font-display text-2xl font-bold sm:text-3xl">Need to discuss a handling requirement?</h2><p className="mt-2 text-sm leading-6 text-[#e1e1ef]">Include your requirements when you prepare an order so they can be reviewed with the matter details.</p></div><Link href="/client/new-order" className="inline-flex shrink-0 items-center gap-2 rounded-btn bg-amber px-5 py-3 text-sm font-bold text-navy hover:bg-amber-hover">Start an order <ArrowRight className="size-4" /></Link></div></section>
  </main>;
}
