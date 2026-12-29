"use client";

import { useEffect, useState } from "react";
import { invoicesApi } from "@/lib/api/invoices";
import { cn } from "@/lib/utils";

/** The real invoice, redrawn by the server shortly after each change. The last picture stays until the next one is ready. */
export function InvoicePreview({ request }: { request: Parameters<typeof invoicesApi.preview>[0] }) {
  const wanted = JSON.stringify(request);
  const [shown, setShown] = useState<{ key: string; pages: string[] } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let stopped = false;
    const timer = setTimeout(() => {
      invoicesApi.preview(JSON.parse(wanted)).then(({ pages }) => { if (!stopped) setShown({ key: wanted, pages }); }, () => { if (!stopped) setFailed(wanted); });
    }, 350);
    return () => { stopped = true; clearTimeout(timer); };
  }, [wanted]);
  const waiting = shown?.key !== wanted && failed !== wanted;
  return <div className="relative rounded-btn bg-skeleton p-3" aria-busy={waiting}>
    {failed === wanted && <p role="alert" className="pb-3 text-center text-xs text-error">The preview couldn&apos;t be updated.</p>}
    {shown ? shown.pages.map((page, i) =>
      // eslint-disable-next-line @next/next/no-img-element -- drawn by the server as data, so there is nothing to optimise
      <img key={i} src={page} alt={`Invoice preview, page ${i + 1} of ${shown.pages.length}`} className={cn("mx-auto w-full max-w-2xl shadow-card", i > 0 && "mt-3")} />)
      : <div className="mx-auto aspect-[17/22] w-full max-w-2xl animate-pulse bg-surface" />}
  </div>;
}
