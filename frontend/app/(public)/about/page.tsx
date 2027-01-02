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
    <PublicPage
      title="About Us"
      lead="Legal transcription and proofreading in Texas UFM, Federal, and Plain Verbatim formats."
      image="/landing/team-recreated.webp"
    >
      <div className="ls-grid2">
        {principles.map(([title, body]) => <section className="ls-panel" key={title}><h2>{title}</h2><p>{body}</p></section>)}
      </div>
      <section className="ls-block ls-panel">
        <h2>What we deliver today</h2>
        <p>We deliver correctly formatted, unsigned reference transcripts. On court orders you can also ask for a certified transcript, which we confirm before work starts. We do not act as the official reporter of record.</p>
      </section>
      <div className="ls-actions ls-block">
        <LoginButton>Start an Order</LoginButton>
        <Link href="/services" className="ls-outline">Our services</Link>
        <Link href="/contact" className="ls-outline">Contact Us</Link>
      </div>
    </PublicPage>
  );
}
