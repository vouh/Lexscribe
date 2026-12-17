"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  FileText,
  Scale,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { PublicFooter } from "@/components/layout/public-site";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { SplitLoginCard } from "@/components/auth/split-login-card";
import { PublicQuoteEstimator } from "@/features/public/public-flows";

const formats = [
  {
    name: "Texas UFM",
    badge: "Texas proceedings",
    description:
      "A Texas Uniform Format option for court proceedings, with numbered lines and matter-specific transcript requirements.",
    points: ["Texas UFM line and page structure", "Certification requirements vary by proceeding", "DOCX and PDF options"],
  },
  {
    name: "Federal Format",
    badge: "Federal proceedings",
    description:
      "A federal transcript option for depositions, hearings, and other proceedings, prepared for the selected matter requirements.",
    points: ["Federal transcript conventions", "Line-numbered layout", "Certification needs reviewed by proceeding"],
  },
  {
    name: "Plain Verbatim",
    badge: "Discovery & Review",
    description:
      "Clean, searchable, word-for-word legal transcripts ideal for witness interviews, internal investigations, and rapid case prep.",
    points: ["Named speakers and timestamps when requested", "Clean or true verbatim", "Proofreading is also available"],
  },
];

const steps = [
  {
    icon: Upload,
    color: "bg-amber text-navy",
    title: "Tell us about the matter",
    body: "Choose the proceeding, transcript format, recording length, and delivery requirements in the order intake.",
  },
  {
    icon: Sparkles,
    color: "bg-coral text-white",
    title: "Review your quote",
    body: "The pricing service estimates the work and delivery window. Review the quote before deciding whether to place the order.",
  },
  {
    icon: ShieldCheck,
    color: "bg-teal text-white",
    title: "Choose the workflow",
    body: "Upload the source recording through the client portal and record whether AI-assisted drafting is authorized for this order.",
  },
  {
    icon: FileCheck2,
    color: "bg-violet text-white",
    title: "Review and receive delivery",
    body: "The selected format and review requirements guide preparation. Follow order status and delivery updates through your client account.",
  },
];

const formatSamples = [
  { title: "Texas UFM", kind: "numbered", lines: [{ number: "001", speaker: "Q.", text: "Please state your name for the record." }, { number: "002", speaker: "A.", text: "Jordan Taylor." }], note: "Court transcript conventions" },
  { title: "Federal", kind: "federal", lines: [{ number: "001", speaker: "Q", text: "Please state your name for the record." }, { number: "002", speaker: "A", text: "Jordan Taylor." }], note: "Federal proceeding format" },
  { title: "Plain Verbatim", kind: "plain", lines: [{ time: "00:00:12", speaker: "INTERVIEWER", text: "Please state your name." }, { time: "00:00:15", speaker: "WITNESS", text: "Jordan Taylor." }], note: "Interviews and business records" },
] as const;

const faqs = [
  { question: "Can I get an estimate before creating an account?", answer: "Yes. Use the estimate form on this page with recording length, speaker count, quality, format, and turnaround. The pricing service returns the amount; the browser does not calculate it." },
  { question: "What transcript formats can I request?", answer: "The site currently describes Texas UFM, Federal, and Plain Verbatim formats. Certification and filing requirements depend on the proceeding; review the service details or ask us if you are unsure." },
  { question: "Do I have to use AI-assisted transcription?", answer: "The order intake records your AI preference for each order. AI-assisted drafting should only be used when authorized. Contact the team if you want to confirm the workflow for a specific order." },
  { question: "How do you handle sensitive information and redaction?", answer: "Sensitive information is flagged for review rather than silently removed. The authorized filing party makes the final redaction decision, and a requested redacted copy is kept separate from the source record." },
  { question: "Can you proofread a transcript I already have?", answer: "Yes. The proofreading service is for reviewing existing transcript text against its source recording for accuracy, speaker attribution, and formatting. Contact us to discuss the files and scope." },
  { question: "How do I ask about a deadline or a custom-volume project?", answer: "Choose the closest turnaround in the estimator, then contact the team with your question. The service must confirm timing for the specific recording and requirements." },
];

export function PublicLanding() {
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginDestination, setLoginDestination] = useState("/client");
  const openLogin = (destination: string) => {
    setLoginDestination(destination);
    setLoginOpen(true);
  };

  return (
    <div className="min-h-dvh bg-bg text-navy-soft">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/90 backdrop-blur">
        <div className="mx-auto flex h-20 max-w-6xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-3">
            <Scale className="size-8 text-amber" strokeWidth={1.7} />
            <div className="leading-none">
              <span className="block font-display text-xl font-bold text-navy">LexScribe</span>
              <span className="mt-0.5 block text-[10px] tracking-[0.32em] text-muted">SOLUTIONS</span>
            </div>
          </Link>

          <nav className="hidden items-center gap-8 text-sm font-semibold text-navy-soft md:flex">
            <a href="#formats" className="hover:text-navy">Formats</a>
            <a href="#workflow" className="hover:text-navy">How It Works</a>
            <a href="#security" className="hover:text-navy">Confidentiality</a>
          </nav>

          <div className="flex items-center gap-3">
            <ThemeToggle />
            <button type="button" onClick={() => openLogin("/client")} className="rounded-pill border border-line bg-surface px-5 py-2.5 text-sm font-semibold text-navy shadow-sm transition-colors hover:bg-cream">Sign In</button>
            <button type="button" onClick={() => openLogin("/client/new-order")} className="hidden items-center gap-2 rounded-pill bg-amber px-5 py-2.5 text-sm font-semibold text-on-accent shadow-sm transition-colors hover:bg-amber-hover sm:inline-flex">Start an Order <ArrowRight className="size-4" /></button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative isolate overflow-hidden bg-white">
        <div aria-hidden className="pointer-events-none absolute -top-24 right-[-7rem] z-0 size-[32rem] rounded-full bg-cream sm:right-[-4rem] lg:right-[2%]" />
        <div className="relative z-10 mx-auto grid max-w-[1200px] items-center gap-10 px-6 py-16 sm:py-20 lg:grid-cols-[0.9fr_1.1fr] lg:gap-8 lg:px-10 lg:py-24">
          <div className="max-w-[510px]">
            <p className="eyebrow">Legal transcription, thoughtfully done</p>
            <h1 className="mt-4 font-display text-[clamp(2.75rem,6vw,4rem)] font-bold leading-[1.08] tracking-tight text-navy">
              The record deserves <span className="relative inline-block">every word.<svg aria-hidden viewBox="0 0 220 18" className="absolute -bottom-2 left-0 h-3 w-full text-coral"><path d="M4 12C52 4 133 4 214 10" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" /></svg></span>
            </h1>
            <p className="mt-7 max-w-[470px] text-base leading-7 text-muted sm:text-lg sm:leading-8">
              Texas UFM, Federal, and Plain Verbatim transcription with a person responsible for reviewing the finished record. Choose the format and review the quote before placing an order.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="#quote-estimator" className="inline-flex min-h-12 items-center gap-2 rounded-btn bg-amber px-6 py-3 text-sm font-semibold text-navy shadow-[0_10px_24px_-8px_rgb(241_165_1_/_0.5)] transition-colors hover:bg-amber-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta">
                Get an Estimate <ArrowRight className="size-4" />
              </Link>
              <Link href="/services" className="inline-flex min-h-12 items-center gap-2 px-4 py-3 text-sm font-semibold text-navy hover:text-terracotta">
                Explore services <ArrowRight className="size-4" />
              </Link>
            </div>
            <p className="mt-5 text-sm text-muted">No account is needed to request an estimate.</p>
          </div>

          <div className="relative mx-auto w-full max-w-[620px] py-5 sm:py-8">
            <div aria-hidden className="absolute inset-x-8 top-2 bottom-5 rounded-[42%_58%_55%_45%/46%_40%_60%_54%] bg-[#fff1da]" />
            <div className="absolute -top-1 right-3 z-10 hidden grid-cols-5 gap-2 text-[13px] font-bold text-[#d9d7d2] sm:grid" aria-hidden>
              {Array.from({ length: 25 }, (_, i) => <span key={i} className={i === 7 ? "text-coral" : i === 18 ? "text-violet" : ""}>+</span>)}
            </div>
            <div className="relative mx-auto max-w-[470px] rotate-[1deg] rounded-[20px] bg-white p-5 shadow-[0_20px_60px_-20px_rgb(24_30_75_/_0.16)] sm:p-8">
              <div className="flex items-center justify-between border-b border-line pb-4">
                <div><p className="text-xs font-semibold uppercase tracking-[0.1em] text-coral">Illustrative transcript preview</p><p className="mt-1 font-display text-xl font-bold text-navy">Texas UFM format</p></div>
                <FileText className="size-7 text-navy" aria-hidden />
              </div>
              <div className="mt-5 flex items-center gap-3 rounded-xl bg-[#fffdfa] px-4 py-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-coral text-white"><span className="sr-only">Audio preview</span><svg aria-hidden viewBox="0 0 12 14" className="ml-0.5 size-3 fill-current"><path d="M11 7 1 13V1z" /></svg></span>
                <div className="flex h-8 flex-1 items-center gap-1" aria-hidden>{[12, 22, 15, 28, 18, 25, 13, 30, 17, 23, 12, 26, 16, 21, 11, 25, 15, 29, 18, 24, 13, 20, 10].map((height, index) => <span key={index} className="w-1 rounded-full bg-[#d9d7d2]" style={{ height }} />)}</div>
                <span className="font-mono text-xs text-muted">00:14</span>
              </div>
              <div className="mt-6 space-y-3 font-mono text-xs leading-6 text-navy-soft sm:text-sm">
                <p className="border-b border-[#f1eee9] pb-2"><span className="mr-3 text-muted">001</span><strong className="mr-2 font-bold">THE COURT:</strong>Please state your appearances.</p>
                <p className="border-b border-[#f1eee9] pb-2"><span className="mr-3 text-muted">002</span><strong className="mr-2 font-bold">COUNSEL:</strong>Good morning, Your Honor.</p>
                <p><span className="mr-3 text-muted">003</span><strong className="mr-2 font-bold">THE COURT:</strong>You may proceed.</p>
              </div>
              <div className="mt-6 flex items-center gap-2 border-t border-line pt-4 text-xs font-semibold text-muted"><CheckCircle2 className="size-4 text-green" /> Format and review requirements are selected for each order</div>
            </div>
            <div className="absolute -bottom-1 left-0 hidden items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-navy shadow-[0_16px_40px_-20px_rgb(24_30_75_/_0.2)] sm:flex"><ShieldCheck className="size-5 text-teal" /> Human review in the workflow</div>
          </div>
        </div>
      </section>

      {/* Formats */}
      <section id="formats" className="border-t border-line/70 bg-surface py-20">
        <div className="mx-auto max-w-6xl px-6">
          <p className="eyebrow">Transcript Standards</p>
          <h2 className="mt-2 font-display text-3xl font-bold text-navy sm:text-4xl">
            Texas UFM, Federal & Plain Verbatim
          </h2>
          <p className="mt-3 max-w-2xl text-muted">
            Every deliverable is generated from versioned formatting rules and linted before release.
          </p>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {formats.map((f) => (
              <div key={f.name} className="flex flex-col rounded-card border border-line bg-bg p-6 shadow-sm">
                <span className="w-fit rounded-pill bg-cream px-3 py-1 text-xs font-semibold text-navy">
                  {f.badge}
                </span>
                <h3 className="mt-4 font-display text-2xl font-semibold text-navy">{f.name}</h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">{f.description}</p>
                <ul className="mt-5 space-y-2 border-t border-line pt-4 text-xs font-semibold text-navy-soft">
                  {f.points.map((pt) => (
                    <li key={pt} className="flex items-center gap-2">
                      <CheckCircle2 className="size-4 shrink-0 text-green" />
                      {pt}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="samples" className="bg-white px-6 py-20 lg:px-10">
        <div className="mx-auto max-w-[1120px]">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="eyebrow">Look at the page</p>
              <h2 className="mt-2 max-w-2xl font-display text-3xl font-bold text-navy sm:text-4xl">See how the formats read.</h2>
              <p className="mt-3 max-w-2xl text-sm leading-7 text-muted">These short examples are illustrative. They show layout differences, not a certified transcript or filing template.</p>
            </div>
            <Link href="/samples" className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-navy hover:text-terracotta">Compare all examples <ArrowRight className="size-4" /></Link>
          </div>
          <div className="mt-8 grid items-start gap-7 md:grid-cols-3 md:gap-5">
            {formatSamples.map((sample, index) => <article key={sample.title} className={`relative overflow-hidden bg-white px-5 pb-5 pt-6 shadow-[0_18px_45px_-30px_rgb(24_30_75_/_0.35)] transition-transform duration-300 hover:-translate-y-1 sm:px-6 sm:pb-6 ${index === 0 ? "rotate-[-1deg] rounded-[3px_18px_4px_16px]" : index === 1 ? "mt-3 rotate-[0.7deg] rounded-[16px_4px_18px_3px]" : "rotate-[-0.5deg] rounded-[5px_15px_3px_18px]"}`}>
              <div className="flex items-start justify-between gap-3 border-b border-[#eee9e1] pb-3">
                <div><p className="font-mono text-[10px] uppercase tracking-[0.1em] text-coral">Illustrative sample</p><h3 className="mt-1 font-display text-xl font-bold text-navy">{sample.title}</h3></div>
                <span aria-hidden className="mt-1 grid size-7 place-items-center rounded-full bg-cream text-[10px] font-bold text-navy">{String(index + 1).padStart(2, "0")}</span>
              </div>
              {sample.kind === "plain" ? <div className="mt-4 space-y-3 font-sans text-xs leading-6 text-navy-soft sm:text-[13px]">
                {sample.lines.map((line) => <p key={line.time} className="relative pl-[76px]"><span className="absolute left-0 top-0 font-mono text-[10px] text-violet">{line.time}</span><strong className="mr-1.5 font-semibold text-navy">{line.speaker}:</strong>{line.text}</p>)}
              </div> : <div className={`mt-4 space-y-2 font-mono text-[11px] leading-6 text-navy-soft sm:text-xs ${sample.kind === "federal" ? "pl-2" : ""}`}>
                {sample.lines.map((line) => <div key={line.number} className={`grid grid-cols-[30px_22px_1fr] gap-2 ${sample.kind === "federal" ? "border-l-2 border-cream-2 pl-2" : ""}`}><span className="text-right text-muted">{line.number}</span><strong className="font-bold text-coral">{line.speaker}</strong><span>{line.text}</span></div>)}
              </div>}
              <p className="mt-5 border-t border-[#eee9e1] pt-3 text-xs italic text-muted">{sample.note}</p>
            </article>)}
          </div>
        </div>
      </section>

      <PublicQuoteEstimator />

      {/* Workflow */}
      <section id="workflow" className="py-20">
        <div className="mx-auto max-w-6xl px-6">
          <p className="eyebrow">How It Works</p>
          <h2 className="mt-2 font-display text-3xl font-bold text-navy sm:text-4xl">
            From confidential audio to certified transcript
          </h2>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ color, icon: Icon, title, body }) => (
              <div key={title} className="rounded-card border border-line bg-surface p-6 shadow-card">
                <div className="flex items-center">
                  <span className={`grid size-11 place-items-center rounded-tile ${color}`}>
                    <Icon className="size-5" />
                  </span>
                </div>
                <h3 className="mt-5 font-display text-lg font-semibold text-navy">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security & CTA */}
      <section id="security" className="px-6 pb-20">
        <div className="mx-auto max-w-6xl rounded-[24px] bg-sidebar px-8 py-14 text-on-navy shadow-pop sm:px-12">
          <div className="grid items-center gap-8 lg:grid-cols-[1.3fr_0.7fr]">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber">
                Security & Confidentiality
              </p>
              <h2 className="mt-2 font-display text-3xl font-bold text-white sm:text-4xl">
                Built for privileged legal evidence.
              </h2>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-on-navy/80">
                The workflow is designed to capture AI authorization for each order, keep the source record separate from any requested redacted copy, and route sensitive-data decisions for human review.
              </p>
            </div>
            <div className="flex flex-col items-start gap-3 lg:items-end">
              <Link
                href="/confidentiality"
                className="inline-flex items-center gap-2 rounded-btn bg-amber px-6 py-3.5 text-sm font-semibold text-white hover:bg-amber-hover"
              >
                Read our confidentiality approach <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section id="faq" className="bg-white px-6 py-20 lg:px-10">
        <div className="mx-auto grid max-w-[1120px] gap-10 lg:grid-cols-[0.7fr_1.3fr]">
          <div>
            <p className="eyebrow">Common questions</p>
            <h2 className="mt-3 font-display text-3xl font-bold text-navy sm:text-4xl">A few details before you begin.</h2>
            <p className="mt-4 text-sm leading-7 text-muted">If you have a matter-specific question, contact the team before uploading confidential material.</p>
            <Link href="/contact" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-navy hover:text-terracotta">Ask a question <ArrowRight className="size-4" /></Link>
          </div>
          <div className="divide-y divide-line border-y border-line">
            {faqs.map(({ question, answer }) => <details key={question} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-navy marker:hidden focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-terracotta">
                {question}<span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-cream text-lg font-normal transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="max-w-2xl pt-3 pr-10 text-sm leading-7 text-muted">{answer}</p>
            </details>)}
          </div>
        </div>
      </section>

      <PublicFooter />
      {loginOpen && <div role="dialog" aria-modal="true" aria-label="Client sign in" className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-xs" onClick={(event) => { if (event.target === event.currentTarget) setLoginOpen(false); }}>
        <SplitLoginCard panelLabel="CLIENT PORTAL" showGoogle destination={loginDestination} onClose={() => setLoginOpen(false)} className="my-auto" />
      </div>}
    </div>
  );
}
