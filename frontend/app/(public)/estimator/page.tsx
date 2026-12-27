import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { PublicIcon } from "@/components/public/icons";

import { PublicPage } from "@/components/public/public-shell";
import { EstimatorFromQuery } from "@/components/public/estimator-page";

export const metadata: Metadata = { title: "Estimate Cost" };

export default function EstimatorPage() {
  return (
    <PublicPage
      eyebrow="Estimate Cost"
      title="Estimate your transcript cost"
      description="Choose your transcript format, enter the details of your recording, and see an estimated price and delivery time."
    >
      <Suspense fallback={<div className="ls-panel">Loading estimator…</div>}>
        <EstimatorFromQuery />
      </Suspense>
      <section className="ls-block ls-grid2">
        <div className="ls-panel">
          <h2>Proofreading</h2>
          <p>Proofreading an existing transcript is priced separately, per page or per audio hour.</p>
          <Link href="/contact?topic=Proofreading" className="ls-more"><PublicIcon name="review" className="size-4" /> Request a proofreading quote</Link>
        </div>
        <div className="ls-panel">
          <h2>Bespoke and large orders</h2>
          <p>Contact us for a separate quote for bespoke or large orders.</p>
          <Link href="/contact?topic=Transcription" className="ls-more"><PublicIcon name="contact" className="size-4" /> Contact Us</Link>
        </div>
      </section>
    </PublicPage>
  );
}
