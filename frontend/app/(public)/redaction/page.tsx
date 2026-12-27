import type { Metadata } from "next";
import Link from "next/link";
import { PublicPage } from "@/components/public/public-shell";

export const metadata: Metadata = { title: "Redaction & QA" };

export default function RedactionPage() {
  return (
    <PublicPage
      eyebrow="Redaction & QA"
      title="Controlled Redaction & QA"
      description="Inline sensitive-data tagging, affirmative sensitive-data indexing, approval controls, and independent QA review."
    >
      <div className="ls-grid3">
        <section className="ls-panel">
          <h2>Tagging sensitive data</h2>
          <p>Transcribers mark sensitive information while preserving the verbatim words. These tags are collected into a sensitive-data index with page and line references.</p>
        </section>
        <section className="ls-panel">
          <h2>Controlled redaction approval</h2>
          <p>The filing party or attorney decides which information to redact, subject to applicable rules. Approved redacted copies are separate from the immutable original transcript.</p>
        </section>
        <section className="ls-panel">
          <h2>Independent QA review</h2>
          <p>Transcripts are checked against versioned formatting rules and reviewed independently before release.</p>
        </section>
      </div>
      <section className="ls-block">
        <h2>Redaction by case type</h2>
        <div className="ls-grid2">
          <div className="ls-panel"><h3>Civil cases</h3><p>Texas civil redaction rules cover information such as Social Security numbers, driver&apos;s licence and passport numbers, financial account numbers, birth dates, home addresses, and the names of minors.</p></div>
          <div className="ls-panel"><h3>Criminal appeals</h3><p>Sensitive information is handled under Texas Rule of Appellate Procedure 9.10 and its applicable exceptions.</p></div>
          <div className="ls-panel"><h3>Juvenile and parental-rights cases</h3><p>Minors&apos; identities are protected using initials or aliases from the start of transcription.</p></div>
          <div className="ls-panel"><h3>Federal cases</h3><p>Federal transcripts follow the federal redaction standard for sensitive personal information.</p></div>
        </div>
      </section>
      <div className="ls-actions">
        <Link href="/confidentiality" className="ls-primary">Confidentiality</Link>
        <Link href="/contact?topic=Confidentiality" className="ls-outline">Discuss your redaction needs</Link>
      </div>
    </PublicPage>
  );
}
