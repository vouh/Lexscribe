import Link from "next/link";
import { ArrowRight } from "lucide-react";

// Public website — Owner: Dev 1 (Ndung'u). Placeholder landing that links to the dashboards.
export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-6 px-6">
      <p className="eyebrow">Texas legal transcription</p>
      <h1 className="font-display text-5xl font-bold text-navy">LexScribe Solutions</h1>
      <p className="text-lg text-muted">
        Secure transcription and proofreading in Texas UFM, Federal and Plain Verbatim formats. AI-assisted drafts,
        always verified by a person.
      </p>
      <div className="flex flex-wrap gap-3">
        {[
          ["Worker Dashboard", "/worker"],
          ["Admin Dashboard", "/admin"],
          ["Client Dashboard", "/client"],
        ].map(([label, href], i) => (
          <Link
            key={href}
            href={href}
            className={
              i === 0
                ? "inline-flex items-center gap-2 rounded-btn bg-amber px-5 py-3 font-semibold text-on-accent hover:bg-amber-hover"
                : "inline-flex items-center gap-2 rounded-btn border border-line bg-surface px-5 py-3 font-semibold text-navy hover:bg-cream"
            }
          >
            {label} <ArrowRight className="size-4" />
          </Link>
        ))}
      </div>
    </main>
  );
}
