"use client";

import Link from "next/link";
import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";

type Pricing = { rate_per_audio_minute: string | null; configured: boolean; quote_rules: { tier_multipliers: Record<string, string>; surcharges: Record<string, string> } };

const TIERS = [["standard", "Standard", "4 to 5 business days"], ["expedited", "Expedited", "2 business days"], ["rush", "Rush", "24 hours"], ["same_day", "Same-day", "Up to 8 hours"]];
const EXTRAS = [["poor_audio", "Poor or inconsistent audio"], ["extra_speaker", "Each speaker after the second"], ["heavy_accents", "Heavy accents"], ["true_verbatim", "True verbatim"], ["timestamps", "Timestamps"]];
const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);

/** Live rates from the backend: nothing is shown when pricing is not configured. */
export function PriceTable() {
  const { data, error, loading } = useResource(() => api<Pricing>("/public/pricing"));
  if (loading && !data) return <div className="ls-panel" aria-busy="true"><p>Loading current rates…</p></div>;
  if (error || !data?.configured || !data.rate_per_audio_minute)
    return <div className="ls-panel"><h2>Ask us for current rates</h2><p>Our rates can&apos;t be shown right now.</p><Link href="/contact?topic=Transcription" className="ls-more">Contact Us</Link></div>;
  const base = Number(data.rate_per_audio_minute);
  return (
    <div className="ls-grid2">
      <div className="ls-tableWrap">
        <table className="ls-table ls-priceTable">
          <caption>Transcription</caption>
          <thead><tr><th scope="col">Turnaround</th><th scope="col">Per audio minute</th></tr></thead>
          <tbody>{TIERS.map(([key, name, time]) => <tr key={key}><th scope="row">{name}<small>{time}</small></th><td>{usd(Math.round(base * Number(data.quote_rules.tier_multipliers[key]) * 100) / 100)}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="ls-tableWrap">
        <table className="ls-table ls-priceTable">
          <caption>Added when they apply</caption>
          <thead><tr><th scope="col">Extra</th><th scope="col">Per audio minute</th></tr></thead>
          <tbody>{EXTRAS.map(([key, name]) => <tr key={key}><th scope="row">{name}</th><td>+{usd(Number(data.quote_rules.surcharges[key]))}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}
