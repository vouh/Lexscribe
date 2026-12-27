import Link from "next/link";
import { PublicIcon } from "./icons";

import { LoginButton, PublicPage } from "./public-shell";
import { formats, steps } from "./content";
import { API_URL } from "@/lib/api/client";

export function FormatDetail({ slug }: { slug: string }) {
  const format = formats.find((f) => f.slug === slug)!;
  return (
    <PublicPage eyebrow="Formats" title={format.name} description={format.description} image="/landing/team-recreated.webp">
      <div className="ls-twoCol">
        <section className="ls-panel">
          <span className="ls-eyebrow">{format.badge}</span>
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
            <pre className={`ls-pre ${slug === "texas-ufm" ? "ls-preBoxed" : ""}`}>{format.sample}</pre>
            <p className="ls-note">Illustrative sample.</p>
            <a href={`${API_URL}/api/v1/public/samples/${slug}.pdf`} target="_blank" rel="noreferrer" className="ls-more">
              Open watermarked PDF sample
            </a>
          </section>
          <section className="ls-panel">
            <h2>Included in this format</h2>
            <ul className="ls-checklist">
              {format.points.map((point) => <li key={point}><PublicIcon name="seal" className="size-4" />{point}</li>)}
            </ul>
            <div className="ls-actions">
              <Link className="ls-primary" href={`/estimator?format=${slug}`}><PublicIcon name="calculator" className="size-4" /> Estimate Cost</Link>
              <Link className="ls-outline" href={`/contact?topic=Transcription&format=${encodeURIComponent(format.name)}`}>Contact Us</Link>
            </div>
          </section>
        </div>
      </div>
      <section className="ls-block">
        <h2>Other transcript formats</h2>
        <div className="ls-grid2">
          {formats.filter((f) => f.slug !== slug).map((f) => (
            <Link key={f.slug} href={`/formats/${f.slug}`} className="ls-panel ls-panelLink">
              <h3>{f.name}</h3>
              <p>{f.description}</p>
              <span className="ls-more">View {f.name} <PublicIcon name="book" className="size-4" /></span>
            </Link>
          ))}
        </div>
        <Link href="/formats" className="ls-more">Compare all formats <PublicIcon name="compare" className="size-4" /></Link>
      </section>
    </PublicPage>
  );
}

const workflowIcons = ["upload", "headphones", "redaction", "delivery"] as const;

export function WorkflowCards() {
  return (
    <div className="ls-process">
      <ol className="ls-processList">
        {steps.map((step, index) => {
          const icon = workflowIcons[index];
          return (
            <li key={step.step}>
              <article className="ls-processCard">
                <div className="ls-processTop">
                  <span className="ls-processIcon"><PublicIcon name={icon} className="size-5" /></span>
                  <span className="ls-processNumber">Step {step.step}</span>
                </div>
                <h2><Link href={step.href} className="hover:underline">{step.title}</Link></h2>
                <p>{step.body}</p>
                <Link href={step.href} className="ls-more" aria-label={`Learn more about ${step.title}`}>
                  Learn more <PublicIcon name="book" className="size-4" />
                </Link>
              </article>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function WorkflowDetail({ index }: { index: number }) {
  const step = steps[index];
  return (
    <PublicPage eyebrow="How It Works" title={step.title} description={step.body} image={step.image}>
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
