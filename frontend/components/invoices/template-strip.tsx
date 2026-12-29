"use client";

import type { InvoiceTemplate } from "@/lib/api/invoices";
import { cn } from "@/lib/utils";

/** Templates as small pictures. Picking one copies its design, which is then free to edit. */
export function TemplateStrip({ templates, chosen, onPick }: { templates: InvoiceTemplate[]; chosen: string | null; onPick: (template: InvoiceTemplate) => void }) {
  return <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-3">
    {templates.map((template) => <li key={template.ref}>
      <button type="button" aria-pressed={chosen === template.ref} onClick={() => onPick(template)} className="group block w-full text-left">
        {/* eslint-disable-next-line @next/next/no-img-element -- a small picture sent as data */}
        <img src={template.thumbnail} alt="" className={cn("w-full rounded-btn border-2 bg-white transition-colors", chosen === template.ref ? "border-amber" : "border-line group-hover:border-muted")} />
        <span className="mt-1 block truncate text-xs font-semibold text-navy">{template.name}</span>
      </button>
    </li>)}
  </ul>;
}
