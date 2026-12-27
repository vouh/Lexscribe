import type { Metadata } from "next";
import Link from "next/link";
import { LoginButton, PublicPage } from "@/components/public/public-shell";
import { PriceTable } from "@/components/public/price-table";

export const metadata: Metadata = { title: "Pricing" };

export default function PricingPage() {
  return (
    <PublicPage eyebrow="Pricing" title="Priced by the audio minute" description="You see the full price before you pay, and it does not change once you accept it." image="/landing/law-recreated.webp">
      <PriceTable />
      <section className="ls-block ls-grid2">
        <div className="ls-panel"><h2>Standard orders</h2><p>Paid in full before work starts. If your recording turns out to be a different length, we send a new quote before you pay.</p></div>
        <div className="ls-panel"><h2>Reviewed quotes</h2><p>Proofreading, redacted copies, other languages, fixed deadlines, and multi-volume orders are quoted individually. Some are split into a 50% deposit and a balance charged on delivery.</p></div>
      </section>
      <div className="ls-actions ls-block">
        <Link href="/estimator" className="ls-primary">Estimate your cost</Link>
        <LoginButton className="ls-outline">Start an Order</LoginButton>
      </div>
    </PublicPage>
  );
}
