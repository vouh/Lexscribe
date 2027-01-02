import type { Metadata } from "next";
import Link from "next/link";
import { PublicIcon } from "@/components/public/icons";

import { PublicPage } from "@/components/public/public-shell";
import { WorkflowCards } from "@/components/public/info-pages";

export const metadata: Metadata = { title: "How It Works" };

export default function HowItWorksPage() {
  return (
    <PublicPage
      title="How It Works"
      lead="From confidential audio to reviewed transcript, in four steps."
    >
      <WorkflowCards />
      <section className="ls-block ls-grid2">
        <div className="ls-panel">
          <h2>Payment</h2>
          <p>You pay 50% before a transcriber is assigned and 50% when your transcript is ready to download. Bespoke and large orders are quoted separately on the same terms.</p>
          <Link href="/estimator" className="ls-more"><PublicIcon name="calculator" /> Estimate your cost</Link>
        </div>
        <div className="ls-panel">
          <h2>Your client account</h2>
          <p>Track your order status, download finished files securely, request revisions, and view invoices in the client portal.</p>
          <Link href="/contact" className="ls-more"><PublicIcon name="chat" /> Contact us with a question</Link>
        </div>
      </section>
    </PublicPage>
  );
}
