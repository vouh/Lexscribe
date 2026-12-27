import type { Metadata } from "next";
import Link from "next/link";
import { PublicIcon } from "@/components/public/icons";

import { CheckCircle2 } from "lucide-react";
import { PublicPage } from "@/components/public/public-shell";
import { formats } from "@/components/public/content";

export const metadata: Metadata = { title: "Transcript Formats" };

export default function FormatsPage() {
  return (
    <PublicPage
      eyebrow="Formats"
      title="Texas UFM, Federal & Plain Verbatim"
      description="Every deliverable is generated from versioned formatting rules and linted before release."
    >
      <div className="ls-grid3">
        {formats.map((f) => (
          <article key={f.slug} className="ls-panel ls-flexPanel">
            <span className="ls-eyebrow">{f.badge}</span>
            <h2>{f.name}</h2>
            <p>{f.description}</p>
            <ul className="ls-checklist">
              {f.points.map((p) => <li key={p}><CheckCircle2 className="size-4" aria-hidden />{p}</li>)}
            </ul>
            <Link href={`/formats/${f.slug}`} className="ls-more"><PublicIcon name="book" className="size-4" /> View {f.name}</Link>
          </article>
        ))}
      </div>

      <section className="ls-block">
        <h2>Compare transcript formats</h2>
        <div className="ls-tableWrap">
          <table className="ls-table">
            <thead>
              <tr>
                <th scope="col">Standard</th>
                {formats.map((f) => <th scope="col" key={f.slug}><Link href={`/formats/${f.slug}`}>{f.name}</Link></th>)}
              </tr>
            </thead>
            <tbody>
              {formats[0].details.map(([label], i) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  {formats.map((f) => <td key={f.slug}>{f.details[i][1]}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="ls-block ls-grid2">
        <div className="ls-panel">
          <h2>Proofreading</h2>
          <p>Already have a transcript? We review it against the audio for errors and format compliance. Proofreading is priced separately, per page or per audio hour.</p>
          <Link href="/contact?topic=Proofreading" className="ls-more"><PublicIcon name="chat" className="size-4" /> Ask about proofreading</Link>
        </div>
        <div className="ls-panel">
          <h2>Certified and uncertified delivery</h2>
          <p>Choose a certified transcript or an uncertified, correctly formatted transcript for your own reporter to certify.</p>
          <Link href="/delivery" className="ls-more"><PublicIcon name="delivery" className="size-4" /> View delivery options</Link>
        </div>
      </section>
    </PublicPage>
  );
}
