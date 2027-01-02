import type { Metadata } from "next";
import Link from "next/link";
import { PublicIcon } from "@/components/public/icons";

import { PublicPage } from "@/components/public/public-shell";
import { formats } from "@/components/public/content";
import { FormatCards } from "@/components/public/info-pages";

export const metadata: Metadata = { title: "Transcript Formats" };

export default function FormatsPage() {
  return (
    <PublicPage
      title="Transcript Formats"
      lead="Select the format that fits your case. Every transcript is checked against its formatting requirements before delivery."
    >
      <FormatCards />

      <section className="ls-block">
        <h2 id="compare-title">Compare transcript formats</h2>
        <div className="ls-tableWrap">
          {/* Phones show this table as stacked blocks, which drops the built-in table roles, so they are set here. */}
          <table role="table" aria-labelledby="compare-title" className="ls-table ls-compare">
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col">Standard</th>
                {formats.map((f) => <th role="columnheader" scope="col" key={f.slug}><Link href={`/formats/${f.slug}`}>{f.name}</Link></th>)}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {formats[0].details.map(([label], i) => (
                <tr role="row" key={label}>
                  <th role="rowheader" scope="row">{label}</th>
                  {formats.map((f) => <td role="cell" key={f.slug}><span className="ls-cellLabel">{f.name}</span><span>{f.details[i][1]}</span></td>)}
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
          <Link href="/contact?topic=Proofreading" className="ls-more"><PublicIcon name="chat" /> Ask about proofreading</Link>
        </div>
        <div className="ls-panel">
          <h2>Unsigned reference delivery</h2>
          <p>We deliver a correctly formatted, unsigned transcript that your own reporter can review and certify. Certification can be requested on court orders.</p>
          <Link href="/delivery" className="ls-more"><PublicIcon name="delivery" /> View delivery options</Link>
        </div>
      </section>
    </PublicPage>
  );
}
