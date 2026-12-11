import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Clock3 } from "lucide-react";

export const metadata: Metadata = { title: "Pricing & Turnaround", description: "Review LexScribe's starting turnaround tiers and pricing factors for legal transcription." };

const tiers = [
  { name: "Standard", time: "4–5 business days", price: "$1.50", description: "For planned matters with a standard turnaround." },
  { name: "Expedited", time: "2 business days", price: "$2.25", description: "For matters that need a shorter delivery window.", featured: true },
  { name: "Rush", time: "24 hours", price: "$3.00", description: "For urgent matters with a 24-hour target." },
  { name: "Same-day", time: "Within 8 hours", price: "$4.00", description: "For matters requiring same-day turnaround." },
];

const factors = [
  ["Audio quality", "Poor or inconsistent audio may affect the estimate."],
  ["Speaker count", "Additional speakers beyond two affect the per-minute rate."],
  ["Accents and language", "Heavy accents or non-native speech may affect the estimate."],
  ["Transcript requirements", "Strict verbatim and timestamping are additional pricing factors."],
];

export default function PricingPage() {
  return <main className="bg-white text-navy-soft">
    <section className="mx-auto max-w-[1120px] px-6 pb-12 pt-12 sm:pt-16 lg:px-10"><p className="eyebrow">Clear turnaround options</p><h1 className="mt-3 max-w-3xl font-display text-4xl font-bold leading-tight tracking-tight text-navy sm:text-5xl">Pricing starts with the recording and the deadline.</h1><p className="mt-5 max-w-2xl text-base leading-8 text-muted">Rates below are per audio minute for a clean recording with two or fewer speakers. Your final quote is calculated by the pricing service using the matter details and selected requirements.</p></section>
    <section className="bg-[#fffdfa] px-6 py-14 sm:py-18 lg:px-10"><div className="mx-auto grid max-w-[1120px] gap-4 sm:grid-cols-2 xl:grid-cols-4">{tiers.map((tier) => <article key={tier.name} className={`rounded-[20px] bg-white p-6 shadow-card ${tier.featured ? "ring-2 ring-amber/60" : ""}`}><div className="flex items-center justify-between"><h2 className="font-display text-xl font-bold text-navy">{tier.name}</h2>{tier.featured && <span className="rounded-full bg-cream px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#8b6200]">Popular</span>}</div><div className="mt-5"><span className="font-display text-4xl font-bold tabular-nums text-navy">{tier.price}</span><span className="ml-1 text-sm text-muted">/ audio minute</span></div><p className="mt-2 text-sm text-muted">Base rate</p><div className="mt-5 flex items-center gap-2 border-t border-line pt-4 text-sm font-semibold text-navy-soft"><Clock3 className="size-4 text-violet" />{tier.time}</div><p className="mt-3 text-sm leading-6 text-muted">{tier.description}</p></article>)}</div></section>
    <section className="mx-auto grid max-w-[1120px] gap-10 px-6 py-16 lg:grid-cols-[0.7fr_1.3fr] lg:px-10"><div><p className="eyebrow">What affects your quote</p><h2 className="mt-3 font-display text-3xl font-bold text-navy">The recording sets the details.</h2><p className="mt-4 text-sm leading-7 text-muted">The estimator uses audio length, speaker count, quality, and turnaround tier. Additional requirements can affect the quote.</p></div><div className="grid gap-3 sm:grid-cols-2">{factors.map(([title, detail]) => <div key={title} className="rounded-card bg-white p-5 shadow-card"><h3 className="font-bold text-navy">{title}</h3><p className="mt-2 text-sm leading-6 text-muted">{detail}</p></div>)}</div></section>
    <section className="px-6 pb-20 lg:px-10"><div className="mx-auto flex max-w-[1120px] flex-col gap-4 rounded-[20px] bg-navy p-7 text-white sm:flex-row sm:items-center sm:justify-between sm:p-10"><div><h2 className="font-display text-2xl font-bold sm:text-3xl">Ready to prepare a quote?</h2><p className="mt-2 text-sm leading-6 text-[#e1e1ef]">Share the audio and matter details. The backend pricing service will provide the authoritative quote.</p></div><Link href="/client/new-order" className="inline-flex shrink-0 items-center gap-2 rounded-btn bg-amber px-5 py-3 text-sm font-bold text-navy hover:bg-amber-hover">Start intake <ArrowRight className="size-4" /></Link></div></section>
  </main>;
}
