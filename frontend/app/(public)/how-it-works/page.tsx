import type { Metadata } from "next";
import Link from "next/link";
import { PublicIcon } from "@/components/public/icons";

import { PublicPage } from "@/components/public/public-shell";
import { WorkflowCards } from "@/components/public/info-pages";

export const metadata: Metadata = { title: "How It Works" };

export default function HowItWorksPage() {
  return (
    <PublicPage
      eyebrow="How It Works"
      title="From confidential audio to certified transcript"
      description="LexScribe Solutions provides legal transcription and proofreading in Texas. We review every transcript against the original recording."
    >
      <WorkflowCards />
      <section className="ls-block ls-grid2">
        <div className="ls-panel">
          <h2>Payment</h2>
          <p>Standard jobs are prepaid in full before a transcriber is assigned. Bespoke and large orders are quoted separately, with 50% paid as a deposit and 50% on delivery.</p>
          <Link href="/estimator" className="ls-more"><PublicIcon name="calculator" className="size-4" /> Estimate your cost</Link>
        </div>
        <div className="ls-panel">
          <h2>Your client account</h2>
          <p>Track your order status, download finished files securely, request revisions, and view invoices in the client portal.</p>
          <Link href="/contact" className="ls-more"><PublicIcon name="chat" className="size-4" /> Contact us with a question</Link>
        </div>
      </section>
    </PublicPage>
  );
}
