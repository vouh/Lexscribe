"use client";

import Link from "next/link";
import { PublicIcon } from "./icons";

import Image from "next/image";
import { LoginButton, PublicHeader, PublicShell } from "./public-shell";
import { FormatCards, WorkflowCards } from "./info-pages";
import { QuoteEstimator } from "./quote-estimator";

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
          <div className="ls-heading">
            <div>
              <h2>Choose your transcript format</h2>
              <p>Select the format that fits your case. Every transcript is checked against its formatting requirements before delivery.</p>
            </div>
            <Link href="/formats" className="ls-more">Compare all formats <PublicIcon name="compare" /></Link>
          </div>
          <FormatCards short />
        </section>

        <section id="workflow" className="ls-container ls-section">
          <div className="ls-heading">
            <h2>From confidential audio to reviewed transcript</h2>
            <Link href="/how-it-works" className="ls-more">How it works <PublicIcon name="book" /></Link>
          </div>
          <WorkflowCards heading="h3" />
        </section>

        <section id="estimator" className="ls-container ls-section">
          <div className="ls-heading">
            <div>
              <h2>Estimate your transcript cost</h2>
              <p>Enter the details of your recording to estimate the price and delivery time.</p>
            </div>
            <Link href="/estimator" className="ls-more">Open the full estimator <PublicIcon name="calculator" /></Link>
          </div>
          <QuoteEstimator />
        </section>

        <section id="security" className="ls-container ls-section">
          <div className="ls-security">
            <Image src="/landing/library-recreated.webp" alt="" fill sizes="(max-width: 1280px) 100vw, 1180px" className="ls-cover" />
            <div>
              <p className="ls-eyebrow">Security & Confidentiality</p>
              <h2>Built for privileged legal evidence.</h2>
              <p>
                Encrypted uploads, virus scanning, access limited to the people assigned to your order,
                and approved redacted copies that preserve your original transcript unchanged.
              </p>
            </div>
            <div className="ls-securityActions">
              <Link href="/confidentiality" className="ls-secondary"><PublicIcon name="confidential" /> Read about confidentiality</Link>
              <LoginButton className="ls-secondary"><PublicIcon name="signIn" /> Sign In to Client Portal</LoginButton>
            </div>
          </div>
        </section>
      </main>

    </PublicShell>
  );
}
