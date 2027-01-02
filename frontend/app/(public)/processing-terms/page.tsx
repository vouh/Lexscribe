"use client";

import Link from "next/link";
import { PublicPage } from "@/components/public/public-shell";
import { ErrorCard, LoadingCard } from "@/components/ui/states";
import { api } from "@/lib/api/client";
import { useResource } from "@/lib/api/use-resource";

type Terms = { version: string | null; wording: string | null; countries: string[] };

export default function ProcessingTerms() {
  const { data, error, loading, reload } = useResource(() => api<Terms>("/public/processing-terms"));
  return (
    <PublicPage title="Processing terms">
      {loading ? <LoadingCard rows={4} /> : error ? <ErrorCard error={error} onRetry={reload} /> : (
        <section className="ls-panel">
          {data?.wording ? (
            <>
              <p className="whitespace-pre-wrap">{data.wording}</p>
              <p className="mt-4">Processing locations: {data.countries.join(", ")}</p>
              <p className="ls-note mt-2">Version {data.version}</p>
            </>
          ) : (
            <>
              <p>Contact our team for the approved processing terms and permitted locations.</p>
              <Link href="/contact?topic=Confidentiality" className="ls-more">Contact Us</Link>
            </>
          )}
        </section>
      )}
    </PublicPage>
  );
}
