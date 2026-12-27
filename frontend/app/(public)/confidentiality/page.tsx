import type { Metadata } from "next";
import Link from "next/link";
import { PublicPage, LoginButton } from "@/components/public/public-shell";

export const metadata: Metadata = { title: "Confidentiality" };

const items = [
  ["Secure uploads", "Recordings are uploaded directly to Cloudflare R2 using presigned, encrypted uploads. Files undergo automated virus scanning and media duration verification."],
  ["Encryption", "Confidential material is encrypted in transit and at rest."],
  ["Restricted access", "Access is limited to the assigned transcriber and quality assurance reviewers through assignment-scoped permissions."],
  ["Confidentiality agreements", "Every transcriber signs a confidentiality agreement and passes a formatting test before receiving live work."],
  ["Immutable originals", "Approved redactions create separate derivative copies. Your original transcript remains unchanged."],
  ["Audit trail", "The platform records an audit trail and chain of custody for each order, including who handled the record and which version they handled."],
  ["AI authorization", "AI assistance is optional. Client consent and administrator permission are required. Every assisted draft still receives human verification and independent QA."],
  ["Retention and deletion", "Original recordings and approved transcript versions are retained. Automatic deletion is currently disabled. Contact our team about case-specific retention and legal-hold requirements."],
];

export default function ConfidentialityPage() {
  return (
    <PublicPage
      eyebrow="Confidentiality"
      title="Built for privileged legal evidence."
      description="How LexScribe Solutions protects your confidential recordings, transcripts, and sensitive information."
    >
      <div className="ls-grid3">
        {items.map(([title, body]) => (
          <section className="ls-panel" key={title}>
            <h2>{title}</h2>
            <p>{body}</p>
          </section>
        ))}
      </div>
      <div className="ls-actions ls-block">
        <LoginButton>Sign In to Client Portal</LoginButton>
        <Link href="/redaction" className="ls-outline">Redaction & QA</Link>
        <Link href="/contact?topic=Confidentiality" className="ls-outline">Ask about confidentiality</Link>
      </div>
    </PublicPage>
  );
}
