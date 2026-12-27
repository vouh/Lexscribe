"use client";

import Link from "next/link";
import { PublicIcon } from "./icons";

import Image from "next/image";
import { LoginButton, PublicHeader, PublicShell } from "./public-shell";
import { formats } from "./content";
import { WorkflowCards } from "./info-pages";
import { QuoteEstimator } from "./quote-estimator";

const formatSummaries = [
  {
    icon: "scales" as const,
    description: "Unsigned reference transcripts in the Texas UFM format.",
    features: ["25 lines per page", "Independent quality review"],
  },
  {
    icon: "gavel" as const,
    description: "Transcripts for federal depositions, hearings, and appellate filings.",
    features: ["Numbered lines", "Federal margins and headers"],
  },
  {
    icon: "headphones" as const,
    description: "Searchable transcripts for interviews, meetings, and investigations.",
    features: ["Speaker timestamps", "Flexible verbatim options"],
  },
];

export function PublicLanding() {
  return (
    <PublicShell>
      <section className={"ls-hero"}>
        <Image
          src="/landing/hero-recreated.webp"
          alt=""
          fill
          preload
          sizes="100vw"
          className={`${"ls-cover"} ${"ls-heroImage"}`}
        />
        <div className={"ls-heroShade"} />

        <PublicHeader />

        <div className={"ls-heroContent"}>
          <p className={"ls-heroEyebrow"}><PublicIcon name="scroll" className="size-4" />Texas Legal Transcription & Proofreading</p>
          <h1>Court-ready<br /> legal transcripts<br /> for your firm.</h1>
          <p className={"ls-heroDescription"}>
            Precision transcription and proofreading in Texas UFM, Federal, and Plain Verbatim formats, combining
            vetted legal transcribers, automated 25-line linting, and auditable
            redaction.
          </p>
          <div className={"ls-heroActions"}>
            <LoginButton>
              <PublicIcon name="order" className="size-4" /> Order a Transcript
            </LoginButton>
            <Link href="/formats" className={"ls-secondary"}><PublicIcon name="compare" className="size-4" /> Compare Formats</Link>
          </div>
        </div>

        <div className={"ls-heroBottom"}>
          <div className={"ls-heroTrust"}>
            <Link href="/formats"><PublicIcon name="scales" className="size-5" /> Texas UFM & Federal Formats</Link>
            <Link href="/confidentiality"><PublicIcon name="confidential" className="size-5" /> Confidential Handling</Link>
            <Link href="/redaction"><PublicIcon name="vault" className="size-5" /> Immutable Originals & Redaction</Link>
            <Link href="/how-it-works/human-verification"><PublicIcon name="review" className="size-5" /> Every line reviewed</Link>
          </div>
        </div>
      </section>

      <main>
        <section id="formats" className="ls-container ls-section">
          <div className="ls-centerHeading ls-formatHeading">
            <span className="ls-eyebrow"><PublicIcon name="scroll" className="size-4" /> Transcript Standards</span>
            <h2>Choose your transcript format</h2>
            <p>Select the format that fits your case. Every transcript is checked against its formatting requirements before delivery.</p>
          </div>

          <div className="ls-formatGrid">
            {formats.map((format, index) => {
              const { icon, description, features } = formatSummaries[index];
              return (
                <article key={format.slug} className="ls-formatCard">
                  <div className="ls-formatTop">
                    <span className="ls-formatIcon"><PublicIcon name={icon} className="size-6" /></span>
                    <span className="ls-formatBadge">{format.badge}</span>
                  </div>
                  <h3>{format.name}</h3>
                  <p className="ls-formatDescription">{description}</p>
                  <ul className="ls-formatFeatures">
                    {features.map((feature) => (
                      <li key={feature}><PublicIcon name="seal" className="size-4" />{feature}</li>
                    ))}
                  </ul>
                  <Link href={`/formats/${format.slug}`} className="ls-formatLink">
                    View {format.name} <PublicIcon name="book" className="size-4" />
                  </Link>
                </article>
              );
            })}
          </div>

          <div className="ls-formatActions">
            <p>Ready to get started?</p>
            <div>
              <Link href="/formats" className="ls-formatCompare">Compare all formats <PublicIcon name="compare" className="size-4" /></Link>
              <LoginButton><PublicIcon name="order" className="size-4" /> Order a Transcript</LoginButton>
            </div>
          </div>
        </section>

        <section id="workflow" className={`${"ls-container"} ${"ls-section"} ${"ls-workflow"}`}>
          <div className={"ls-centerHeading"}>
            <span className="ls-headingIcon"><PublicIcon name="headphones" className="size-6" /></span>
            <h2>From confidential audio to reviewed transcript</h2>
          </div>
          <WorkflowCards />
        </section>

        <section id="estimator" className="ls-container ls-section">
          <div className="ls-splitHeading">
            <div>
              <span className="ls-eyebrow">Pricing & Turnaround</span>
              <h2>Estimate your transcript cost</h2>
            </div>
            <p>Enter the details of your recording to estimate the price and delivery time. <Link href="/estimator" className="ls-inline">Open the full estimator</Link></p>
          </div>
          <QuoteEstimator />
        </section>

        <section className="ls-container ls-contactBand">
          <div>
            <h2>Have a question about your transcript?</h2>
            <p>Contact LexScribe Solutions about transcription, proofreading, or a large order.</p>
          </div>
          <Link href="/contact" className="ls-primary"><PublicIcon name="contact" className="size-4" /> Contact Us</Link>
        </section>

        <section id="security" className={`${"ls-container"} ${"ls-securityWrap"}`}>
          <div className={"ls-security"}>
            <Image src="/landing/library-recreated.webp" alt="" fill sizes="(max-width: 1280px) 100vw, 1180px" className={"ls-cover"} />
            <div>
              <p className={"ls-eyebrow"}>Security & Confidentiality</p>
              <h2>Built for privileged legal evidence.</h2>
              <p>
                Presigned Cloudflare R2 uploads, ClamAV scanning, assignment-scoped RBAC,
                and approved redacted copies that preserve your original transcript unchanged.
              </p>
              <Link href="/confidentiality" className="ls-more">Read about confidentiality <PublicIcon name="confidential" className="size-4" /></Link>
            </div>
            <div className={"ls-securityActions"}>
              <LoginButton>
                <PublicIcon name="signIn" className="size-4" /> Sign In to Client Portal
              </LoginButton>
            </div>
          </div>
        </section>
      </main>

    </PublicShell>
  );
}
