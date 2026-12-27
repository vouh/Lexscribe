import type { Metadata } from "next";
import Link from "next/link";
import { LoginButton, PublicPage } from "@/components/public/public-shell";

export const metadata: Metadata = { title: "Services" };

const services = [
  { title: "Legal transcription", body: "Hearings, trials, depositions, examinations under oath, and sworn statements, prepared from your audio or video.", href: "/formats", link: "Compare formats" },
  { title: "Transcript proofreading", body: "Send a transcript you already have. We check it against the recording for errors and format compliance.", href: "/contact?topic=Proofreading", link: "Ask about proofreading" },
  { title: "Redacted copies", body: "A separate copy with approved sensitive details masked. Your attorney or filing party approves what is redacted.", href: "/redaction", link: "How redaction works" },
  { title: "Plain verbatim records", body: "Interviews, meetings, and research recordings with full speaker names, in true or clean verbatim.", href: "/formats/plain-verbatim", link: "See the format" },
  { title: "Large and multi-volume matters", body: "Long records can be split into volumes with continuous page numbers. We review these orders and quote them individually.", href: "/contact?topic=Transcription", link: "Discuss a large matter" },
  { title: "Faster turnaround", body: "Choose standard, expedited, rush, or same-day delivery when you order.", href: "/delivery", link: "Turnaround options" },
];

export default function ServicesPage() {
  return (
    <PublicPage eyebrow="Services" title="Transcription and proofreading for Texas legal work" description="Every transcript is checked against the original recording by a second reviewer before you receive it." image="/landing/verify-recreated.webp">
      <div className="ls-grid3">
        {services.map((s) => (
          <article className="ls-panel ls-flexPanel" key={s.title}><h2>{s.title}</h2><p>{s.body}</p><Link href={s.href} className="ls-more">{s.link}</Link></article>
        ))}
      </div>
      <div className="ls-actions ls-block">
        <LoginButton>Start an Order</LoginButton>
        <Link href="/pricing" className="ls-outline">See pricing</Link>
      </div>
    </PublicPage>
  );
}
