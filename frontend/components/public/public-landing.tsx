"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  FileText,
  Lock,
  Scale,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { SplitLoginCard } from "@/components/auth/split-login-card";
import { signInError } from "@/components/auth/role-gate";
import { publicApi } from "@/lib/api/public";
import { ThemeToggle } from "@/components/layout/theme-toggle";

const formats = [
  {
    name: "Texas UFM",
    badge: "Court Certified",
    description:
      "Strict Texas Uniform Format Manual compliance: 25 lines per page, exact Q/A indentation, speaker attribution, and CSR-ready certification blocks.",
    points: ["25-line automated layout linter", "Texas CSR certification ready", "DOCX & court-ready PDF"],
  },
  {
    name: "Federal Format",
    badge: "Federal Courts",
    description:
      "Formatted to Judicial Conference of the United States standards for federal depositions, hearings, and appellate filings.",
    points: ["Standardized federal margins & headers", "Line-numbered transcript output", "Verbatim accuracy audit"],
  },
  {
    name: "Plain Verbatim",
    badge: "Discovery & Review",
    description:
      "Clean, searchable, word-for-word legal transcripts ideal for witness interviews, internal investigations, and rapid case prep.",
    points: ["Speaker-turn timestamps", "Matter glossary alignment", "Fast turnaround options"],
  },
];

const steps = [
  {
    step: "01",
    icon: Upload,
    title: "Upload Confidential Media",
    body: "Direct-to-Cloudflare R2 encrypted uploads with automated virus scanning and media duration verification.",
  },
  {
    step: "02",
    icon: Sparkles,
    title: "AI Draft + Human Verification",
    body: "Per-order AI consent. Every AI-assisted draft is verified word-for-word by a vetted legal transcriber against the audio.",
  },
  {
    step: "03",
    icon: ShieldCheck,
    title: "Controlled Redaction & QA",
    body: "Inline sensitive-data tagging, affirmative sensitive-data indexing, human approval locks, and independent QA review.",
  },
  {
    step: "04",
    icon: FileCheck2,
    title: "Certified Delivery",
    body: "Download immutable originals and approved redacted derivatives in DOCX and PDF, verified against 25-line rules.",
  },
];

export function PublicLanding() {
  const router = useRouter();
  const landingHome = useRef("/client");
  const [loginOpen, setLoginOpen] = useState(false);
  const [currentYear, setCurrentYear] = useState<number | null>(null);

  useEffect(() => {
    setCurrentYear(new Date().getFullYear());
  }, []);

  return (
    <div className="min-h-dvh bg-bg text-navy-soft">
      {/* Top Navbar */}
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
            <Link href="/admin" className="text-muted hover:text-navy">Staff Portal</Link>
          </nav>

          <div className="flex items-center gap-3">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              className="rounded-pill border border-line bg-surface px-5 py-2.5 text-sm font-semibold text-navy shadow-sm transition-colors hover:bg-cream"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              className="hidden items-center gap-2 rounded-pill bg-amber px-5 py-2.5 text-sm font-semibold text-on-accent shadow-sm transition-colors hover:bg-amber-hover sm:inline-flex"
            >
              Start an Order <ArrowRight className="size-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-6 pt-16 pb-20 lg:pt-24 lg:pb-24">
        <div className="grid items-center gap-12 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <p className="eyebrow">Texas Legal Transcription & Proofreading</p>
            <h1 className="mt-3 font-display text-4xl leading-[1.12] font-bold text-navy sm:text-5xl lg:text-6xl">
              Court-ready legal transcripts, verified by humans.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
              Precision transcription and proofreading in Texas UFM, Federal, and Plain Verbatim formats—combining
              controlled AI-assisted drafts with vetted legal transcribers, automated 25-line linting, and auditable
              redaction.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => setLoginOpen(true)}
                className="inline-flex items-center gap-2 rounded-btn bg-amber px-6 py-3.5 text-sm font-semibold text-on-accent shadow-sm hover:bg-amber-hover"
              >
                Order a Transcript <ArrowRight className="size-4" />
              </button>
              <a
                href="#formats"
                className="inline-flex items-center gap-2 rounded-btn border border-line bg-surface px-6 py-3.5 text-sm font-semibold text-navy hover:bg-cream"
              >
                Compare Formats
              </a>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-muted">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="size-4 text-green" /> Texas UFM & Federal Compliant
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="size-4 text-green" /> Per-Order AI Opt-Out
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="size-4 text-green" /> Immutable Originals & Redaction
              </span>
            </div>
          </div>

          {/* Right visual summary card */}
          <div className="rounded-card border border-line bg-surface p-6 shadow-pop sm:p-8">
            <div className="flex items-center justify-between border-b border-line pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-terracotta">Instant Overview</p>
                <p className="mt-1 font-display text-xl font-semibold text-navy">Built for Texas Litigators</p>
              </div>
              <span className="grid size-12 place-items-center rounded-tile bg-cream text-navy">
                <FileText className="size-6" />
              </span>
            </div>
            <dl className="mt-6 grid grid-cols-2 gap-4">
              <div className="rounded-tile bg-bg p-4">
                <dt className="text-xs font-semibold text-muted">Format Standards</dt>
                <dd className="mt-1 font-display text-2xl font-bold text-navy">3</dd>
                <p className="mt-0.5 text-xs text-muted">Texas UFM · Federal · PV</p>
              </div>
              <div className="rounded-tile bg-bg p-4">
                <dt className="text-xs font-semibold text-muted">Human Verification</dt>
                <dd className="mt-1 font-display text-2xl font-bold text-navy">100%</dd>
                <p className="mt-0.5 text-xs text-muted">Every line reviewed</p>
              </div>
              <div className="rounded-tile bg-bg p-4">
                <dt className="text-xs font-semibold text-muted">Page Rule Linting</dt>
                <dd className="mt-1 font-display text-2xl font-bold text-navy">25 lines</dd>
                <p className="mt-0.5 text-xs text-muted">Automated DOCX/PDF check</p>
              </div>
              <div className="rounded-tile bg-bg p-4">
                <dt className="text-xs font-semibold text-muted">Redaction Integrity</dt>
                <dd className="mt-1 font-display text-2xl font-bold text-navy">Locked</dd>
                <p className="mt-0.5 text-xs text-muted">Approval & audit trail</p>
              </div>
            </dl>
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

      {/* Workflow */}
      <section id="workflow" className="py-20">
        <div className="mx-auto max-w-6xl px-6">
          <p className="eyebrow">How It Works</p>
          <h2 className="mt-2 font-display text-3xl font-bold text-navy sm:text-4xl">
            From confidential audio to certified transcript
          </h2>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ step, icon: Icon, title, body }) => (
              <div key={step} className="rounded-card border border-line bg-surface p-6 shadow-card">
                <div className="flex items-center justify-between">
                  <span className="grid size-11 place-items-center rounded-tile bg-cream text-navy">
                    <Icon className="size-5" />
                  </span>
                  <span className="font-mono text-xs font-semibold text-muted">{step}</span>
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
                Presigned Cloudflare R2 uploads, ClamAV scanning, assignment-scoped RBAC, per-order AI opt-out,
                and human-approved derivative redaction that never alters your immutable original transcript.
              </p>
            </div>
            <div className="flex flex-col items-start gap-3 lg:items-end">
              <button
                type="button"
                onClick={() => setLoginOpen(true)}
                className="inline-flex items-center gap-2 rounded-pill bg-amber px-6 py-3.5 text-sm font-semibold text-on-accent hover:bg-amber-hover"
              >
                <Lock className="size-4" /> Sign In to Client Portal
              </button>
              <Link href="/admin" className="text-xs font-semibold text-on-navy/75 hover:text-white">
                Staff or Admin? Sign in here →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-line py-8 text-center text-xs text-muted">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6">
          <p>© {currentYear ? `${currentYear} ` : ""}LexScribe Solutions. Texas Legal Transcription & Proofreading.</p>
          <div className="flex items-center gap-6">
            <button type="button" onClick={() => setLoginOpen(true)} className="hover:text-navy">
              Client Login
            </button>
            <Link href="/worker" className="hover:text-navy">Worker Portal</Link>
            <Link href="/admin" className="hover:text-navy">Admin Login</Link>
          </div>
        </div>
      </footer>

      {/* Public Site Login Modal (with Sign in with Google) */}
      {loginOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Sign in to LexScribe Solutions"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLoginOpen(false);
          }}
        >
          <SplitLoginCard
            variant="stacked"
            panelLabel="CLIENT PORTAL"
            showGoogle
            allowSelfRegister
            onClose={() => setLoginOpen(false)}
            onSignIn={async (email, password) => {
              try {
                const session = await publicApi.login(email, password);
                landingHome.current = session.must_change_password ? "/change-password" : session.home;
              } catch (err) {
                throw new Error(signInError(err));
              }
            }}
            onRegister={async (fields) => {
              try {
                await publicApi.register(fields);
              } catch (err) {
                throw new Error(signInError(err));
              }
            }}
            onSuccess={() => {
              setLoginOpen(false);
              router.push(landingHome.current);
            }}
          />
        </div>
      )}
    </div>
  );
}
