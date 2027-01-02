import type { Metadata } from "next";
import Link from "next/link";
import { LoginButton, PublicPage } from "@/components/public/public-shell";
import { PriceTable } from "@/components/public/price-table";

export const metadata: Metadata = { title: "Pricing" };

export default function PricingPage() {
  return (
    <PublicPage
      title="Pricing"
      lead="Transcription is priced per audio minute, based on your turnaround and recording."
      image="/landing/law-recreated.webp"
    >
      <PriceTable />
      <section className="ls-block ls-grid2">
        <div className="ls-panel"><h2>Standard orders</h2><p>Pay 50% before work starts and 50% when your transcript is ready. If your recording turns out to be a different length, we send a new quote before you pay.</p></div>
        <div className="ls-panel"><h2>Reviewed quotes</h2><p>Proofreading, other languages, fixed deadlines, and multi-volume orders are quoted individually. Payment is the same: 50% before and 50% after.</p></div>
      </section>
      <div className="ls-actions ls-block">
        <Link href="/estimator" className="ls-primary">Estimate your cost</Link>
        <LoginButton className="ls-outline">Start an Order</LoginButton>
      </div>
    </PublicPage>
  );
}
