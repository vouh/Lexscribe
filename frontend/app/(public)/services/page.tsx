import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BadgeCheck, BookOpenText, FileCheck2, FileText, MessageSquareText, ShieldCheck } from "lucide-react";

export const metadata: Metadata = { title: "Transcription Services", description: "Explore Texas UFM, Federal, Plain Verbatim transcription, and proofreading services from LexScribe." };

const formats = [
  { title: "Texas UFM", use: "Texas court proceedings", detail: "Structured for the Texas Uniform Format, with numbered lines and court transcript conventions.", cert: "CSR or court-approved certification, where required", icon: BookOpenText },
  { title: "Federal", use: "Federal court proceedings", detail: "Prepared for federal transcript conventions, with numbered lines and matter-specific requirements.", cert: "Certification requirements depend on the proceeding", icon: FileCheck2 },
  { title: "Plain Verbatim", use: "Interviews and business records", detail: "Named speakers and timestamps, with true or clean verbatim selected to fit your use case.", cert: "Typically delivered without a court certificate", icon: MessageSquareText },
];

export default function ServicesPage() {
  return <main className="bg-white text-navy-soft">
    <section className="mx-auto max-w-[1120px] px-6 pb-14 pt-12 sm:pb-20 sm:pt-16 lg:px-10">
      <p className="eyebrow">Our services</p><h1 className="mt-3 max-w-3xl font-display text-4xl font-bold leading-tight tracking-tight text-navy sm:text-5xl">Transcription built around the record you need.</h1><p className="mt-5 max-w-2xl text-base leading-8 text-muted">Choose the transcript format that fits your matter. Each order captures the proceeding, certification, source material, and delivery requirements up front.</p>
      <div className="mt-9 flex flex-wrap gap-3"><Link href="/client/new-order" className="inline-flex items-center gap-2 rounded-btn bg-amber px-5 py-3 text-sm font-bold text-navy shadow-sm hover:bg-amber-hover">Start an order <ArrowRight className="size-4" /></Link><Link href="/confidentiality" className="inline-flex items-center gap-2 rounded-btn border border-line px-5 py-3 text-sm font-bold text-navy hover:bg-cream">Our confidentiality approach <ShieldCheck className="size-4" /></Link></div>
    </section>
    <section className="bg-[#fffdfa] px-6 py-16 sm:py-20 lg:px-10"><div className="mx-auto max-w-[1120px]"><div className="grid gap-5 md:grid-cols-3">{formats.map(({ title, use, detail, cert, icon: Icon }) => <article key={title} className="rounded-[20px] bg-white p-6 shadow-card sm:p-7"><span className="grid size-12 place-items-center rounded-[15px] bg-cream text-navy"><Icon className="size-6" /></span><p className="mt-5 text-xs font-bold uppercase tracking-wide text-coral">{use}</p><h2 className="mt-1 font-display text-2xl font-bold text-navy">{title}</h2><p className="mt-3 text-sm leading-7 text-muted">{detail}</p><div className="mt-5 border-t border-line pt-4"><p className="text-xs font-bold uppercase tracking-wide text-muted">Certification</p><p className="mt-1 text-sm leading-6 text-navy-soft">{cert}</p></div></article>)}</div></div></section>
    <section className="mx-auto max-w-[1120px] px-6 py-16 sm:py-20 lg:px-10"><div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-center"><div><p className="eyebrow">Beyond transcription</p><h2 className="mt-3 font-display text-3xl font-bold text-navy">Proofreading and scoping</h2><p className="mt-4 text-base leading-7 text-muted">Already have a transcript? Request a review against the source recording for accuracy, speaker attribution, and formatting consistency.</p></div><div className="grid gap-4 sm:grid-cols-2"><Feature icon={FileText} title="Transcript proofreading" text="Review text against audio and identify corrections for the record." /><Feature icon={BadgeCheck} title="Format-aware QA" text="Check the transcript against the selected format and matter requirements." /></div></div></section>
    <section className="px-6 pb-20 lg:px-10"><div className="mx-auto flex max-w-[1120px] flex-col gap-4 rounded-[20px] bg-navy p-7 text-white sm:flex-row sm:items-center sm:justify-between sm:p-10"><div><h2 className="font-display text-2xl font-bold sm:text-3xl">Not sure what your matter needs?</h2><p className="mt-2 text-sm leading-6 text-[#e1e1ef]">Start an intake and record the proceeding, format, and delivery requirements.</p></div><Link href="/client/new-order" className="inline-flex shrink-0 items-center gap-2 rounded-btn bg-amber px-5 py-3 text-sm font-bold text-navy hover:bg-amber-hover">Get started <ArrowRight className="size-4" /></Link></div></section>
  </main>;
}

function Feature({ icon: Icon, title, text }: { icon: typeof FileText; title: string; text: string }) { return <div className="rounded-card bg-white p-5 shadow-card"><Icon className="size-5 text-violet" /><h3 className="mt-3 font-bold text-navy">{title}</h3><p className="mt-2 text-sm leading-6 text-muted">{text}</p></div>; }
