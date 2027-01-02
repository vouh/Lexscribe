import type { CSSProperties } from "react";
import Link from "next/link";
import { PublicIcon } from "./icons";

import { LoginButton, PublicPage } from "./public-shell";
import { formats, steps } from "./content";
import { API_URL } from "@/lib/api/client";

/** One card per format. `short` is the homepage version; the Formats page shows the full description. */
export function FormatCards({ short = false }: { short?: boolean }) {
  const Heading = short ? "h3" : "h2";
  return (
    <div className="ls-grid3">
      {formats.map((format) => (
        <article key={format.slug} className="ls-panel ls-formatCard">
          <div className="ls-cardTop">
            <span className="ls-cardIcon"><PublicIcon name={format.icon} className="size-5" /></span>
            <span className="ls-cardTag">{format.badge}</span>
          </div>
          <Heading>{format.name}</Heading>
          <p>{short ? format.summary : format.description}</p>
          <ul className="ls-checklist">
            {(short ? format.highlights : format.points).map((point) => (
              <li key={point}><PublicIcon name="seal" />{point}</li>
            ))}
          </ul>
          <Link href={`/formats/${format.slug}`} className="ls-more">View {format.name}</Link>
        </article>
      ))}
    </div>
  );
}

/** Characters before the speech starts, so that wrapped words line up with it. */
const sampleIndent = (line: string) => Math.min(line.match(/^(\s*\d+\s+\S+\s+|\[[\d:]+\]\s+)/)?.[0].length ?? 0, 14);

export function FormatDetail({ slug }: { slug: string }) {
  const format = formats.find((f) => f.slug === slug)!;
  return (
    <PublicPage title={format.name} lead={format.description} image="/landing/team-recreated.webp">
      <div className="ls-twoCol">
        <section className="ls-panel">
          <h2>Format requirements</h2>
          <dl className="ls-details">
            {format.details.map(([term, value]) => (
              <div key={term}><dt>{term}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        </section>
        <div className="ls-stack">
          <section className="ls-panel ls-panelDark">
            <h2>Sample transcript</h2>
            <div className={`ls-pre ${slug === "texas-ufm" ? "ls-preBoxed" : ""}`}>
              {format.sample.split("\n").map((line) => (
                <span key={line} style={{ "--hang": `${sampleIndent(line)}ch` } as CSSProperties}>{line}</span>
              ))}
            </div>
            <div className="ls-sampleFoot">
              <p className="ls-note">Illustrative sample.</p>
              <a href={`${API_URL}/api/v1/public/samples/${slug}.pdf`} target="_blank" rel="noreferrer" className="ls-more">
                Open watermarked PDF sample
              </a>
            </div>
          </section>
          <section className="ls-panel ls-flexPanel">
            <h2>Included in this format</h2>
            <ul className="ls-checklist">
              {format.points.map((point) => <li key={point}><PublicIcon name="seal" />{point}</li>)}
            </ul>
            <div className="ls-actions">
              <Link className="ls-primary" href={`/estimator?format=${slug}`}><PublicIcon name="calculator" /> Estimate Cost</Link>
              <Link className="ls-outline" href={`/contact?topic=Transcription&format=${encodeURIComponent(format.name)}`}>Contact Us</Link>
            </div>
          </section>
        </div>
      </div>
      <section className="ls-block">
        <div className="ls-heading">
          <h2>Other transcript formats</h2>
          <Link href="/formats" className="ls-more">Compare all formats <PublicIcon name="compare" /></Link>
        </div>
        <div className="ls-grid2">
          {formats.filter((f) => f.slug !== slug).map((f) => (
            <Link key={f.slug} href={`/formats/${f.slug}`} className="ls-panel ls-panelLink">
              <h3>{f.name}</h3>
              <p>{f.description}</p>
              <span className="ls-more">View {f.name}</span>
            </Link>
          ))}
        </div>
      </section>
    </PublicPage>
  );
}

const workflowIcons = ["upload", "headphones", "redaction", "delivery"] as const;

export function WorkflowCards({ heading: Heading = "h2" }: { heading?: "h2" | "h3" }) {
  return (
    <ol className="ls-processList ls-grid4">
      {steps.map((step, index) => (
        <li key={step.step}>
          <article className="ls-panel ls-flexPanel">
            <div className="ls-cardTop">
              <span className="ls-cardIcon"><PublicIcon name={workflowIcons[index]} className="size-5" /></span>
              <span className="ls-cardTag">Step {index + 1}</span>
            </div>
            <Heading>{step.title}</Heading>
            <p>{step.body}</p>
            <Link href={step.href} className="ls-more" aria-label={`Learn more about ${step.title}`}>Learn more</Link>
          </article>
        </li>
      ))}
    </ol>
  );
}

export function WorkflowDetail({ index }: { index: number }) {
  const step = steps[index];
  return (
    <PublicPage title={step.title} lead={step.body} image={step.image}>
      <div className="ls-grid3">
        {step.details.map(([title, body]) => (
          <section className="ls-panel" key={title}>
            <h2>{title}</h2>
            <p>{body}</p>
          </section>
        ))}
      </div>
      <div className="ls-actions ls-block">
        <LoginButton>Sign In to Client Portal</LoginButton>
        <Link href="/how-it-works" className="ls-outline">View the full process</Link>
        <Link href="/confidentiality" className="ls-outline">Confidentiality</Link>
      </div>
    </PublicPage>
  );
}
