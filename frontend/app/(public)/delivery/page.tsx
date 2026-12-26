import type { Metadata } from "next";
import Link from "next/link";
import { PublicPage, LoginButton } from "@/components/public/public-shell";

export const metadata: Metadata = { title: "Transcript Delivery" };

export default function DeliveryPage() {
  return (
    <PublicPage
      eyebrow="Delivery"
      title="Certified and uncertified delivery"
      description="Download immutable originals and approved redacted derivatives in DOCX and PDF, verified against 25-line rules."
      image="/landing/law-recreated.webp"
    >
      <div className="ls-grid2">
        <section className="ls-panel">
          <h2>Certified transcripts</h2>
          <p>Certified transcripts are signed by a Texas CSR or, for a transcription of a non-stenographic recording, by a court-approved transcriber. Federal records are certified by an official court reporter.</p>
        </section>
        <section className="ls-panel">
          <h2>Uncertified transcripts</h2>
          <p>We deliver a correctly formatted, unsigned transcript for your own reporter to certify.</p>
        </section>
        <section className="ls-panel">
          <h2>DOCX & PDF files</h2>
          <p>Download your original transcript and any approved redacted copies securely from the client portal. Every deliverable is checked against the applicable formatting rules before release.</p>
        </section>
        <section className="ls-panel">
          <h2>Turnaround options</h2>
          <dl className="ls-details">
            <div><dt>Standard</dt><dd>4 to 5 business days</dd></div>
            <div><dt>Expedited</dt><dd>2 business days</dd></div>
            <div><dt>Rush</dt><dd>24 hours</dd></div>
            <div><dt>Same-day</dt><dd>Up to 8 hours</dd></div>
          </dl>
        </section>
      </div>
      <div className="ls-actions ls-block">
        <LoginButton>Sign In to Client Portal</LoginButton>
        <Link href="/estimator" className="ls-outline">Estimate Cost</Link>
      </div>
    </PublicPage>
  );
}
