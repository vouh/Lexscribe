import type { Metadata } from "next";
import Link from "next/link";
import { LoginButton, PublicPage } from "@/components/public/public-shell";

export const metadata: Metadata = { title: "About Us" };

const principles = [
  ["Texas legal work", "We focus on Texas: UFM trial and appellate layouts, federal proceedings held in the state, and plain verbatim records for discovery and review."],
  ["Two sets of eyes", "One person prepares the transcript and a different person reviews it against the recording. Nobody signs off on their own work."],
  ["Confidential by default", "Everyone who handles a recording has signed a confidentiality agreement, and sees only the orders assigned to them."],
  ["The original stays intact", "Redactions are always made on a separate copy. The approved original is never edited after delivery."],
];

export default function AboutPage() {
  return (
    <PublicPage eyebrow="About Us" title="Legal transcripts, prepared with care" description="LexScribe Solutions prepares and proofreads transcripts for Texas attorneys, law firms, and court reporters." image="/landing/team-recreated.webp">
      <div className="ls-grid2">
        {principles.map(([title, body]) => <section className="ls-panel" key={title}><h2>{title}</h2><p>{body}</p></section>)}
      </div>
      <section className="ls-block ls-panel">
        <h2>What we deliver today</h2>
        <p>We deliver correctly formatted, unsigned reference transcripts. We do not certify transcripts or act as the official reporter of record.</p>
      </section>
      <div className="ls-actions ls-block">
        <LoginButton>Start an Order</LoginButton>
        <Link href="/services" className="ls-outline">Our services</Link>
        <Link href="/contact" className="ls-outline">Contact Us</Link>
      </div>
    </PublicPage>
  );
}
