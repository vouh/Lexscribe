import type { Metadata } from "next";
import Link from "next/link";
import { PublicPage, LoginButton } from "@/components/public/public-shell";

export const metadata: Metadata = { title: "Transcript Delivery" };

export default function DeliveryPage() {
  return (
    <PublicPage
      title="Transcript Delivery"
      lead="Download your original transcript and approved redacted copies in DOCX and PDF."
      image="/landing/law-recreated.webp"
    >
      <div className="ls-grid2">
        <section className="ls-panel">
          <h2>Certified transcripts</h2>
          <p>Ask for certification when you order a court transcript. We confirm it for each order, and an independent, credentialed certifier signs it after quality review. Plain verbatim transcripts cannot be certified.</p>
        </section>
        <section className="ls-panel">
          <h2>Uncertified transcripts</h2>
          <p>Unless certification is confirmed on your order, we deliver a correctly formatted, unsigned transcript for your own reporter to certify.</p>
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
