"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { Can } from "@/lib/auth/access";
import { NewAssessment } from "./new-assessment";

const HOME = "/admin/assessments";
const TABS = [
  { label: "All assessments", href: HOME },
  { label: "Compulsory", href: `${HOME}?show=compulsory` },
  { label: "Drafts", href: `${HOME}?show=drafts` },
  { label: "Submissions and scores", href: `${HOME}/scores` },
];

/** Sub-pages and the New assessment button. The builder has its own header, which guards unsaved questions. */
export function AssessmentsHeader() {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const show = params.get("show");
  const status = params.get("status") ?? "";
  const [adding, setAdding] = useState(false);
  if (pathname !== HOME && pathname !== `${HOME}/scores`) return null;
  const current = pathname === HOME && (show === "compulsory" || show === "drafts") ? `${HOME}?show=${show}` : pathname;
  return (
    <div className="mb-5 space-y-4">
      <div className="flex flex-nowrap items-center gap-3">
        <div className="min-w-0 flex-1 overflow-x-auto">
        <nav aria-label="Assessment sections" className="flex w-max gap-1 rounded-btn border border-line bg-surface p-1">
          {TABS.map(({ label, href }) => (
            <Link key={href} href={href} aria-current={href === current ? "page" : undefined}
              className={cn("whitespace-nowrap rounded-[7px] px-4 py-2.5 text-center text-sm font-semibold", href === current ? "bg-amber text-on-accent" : "text-navy hover:bg-cream")}>{label}</Link>
          ))}
        </nav>
        </div>
        {pathname === `${HOME}/scores` && <select aria-label="Filter assessment results" value={status} onChange={(event) => {
          const next = new URLSearchParams(params.toString());
          if (event.target.value) next.set("status", event.target.value); else next.delete("status");
          router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
        }} className="w-44 shrink-0 rounded-btn border border-line bg-surface px-3 py-2.5 text-sm text-navy">
          <option value="">All results</option><option value="pending_review">Awaiting marking</option><option value="graded">Marked</option>
        </select>}
        <Can need="assessments.edit"><Button className="shrink-0 whitespace-nowrap" onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden />New assessment</Button></Can>
      </div>
      {adding && <NewAssessment onClose={() => setAdding(false)} />}
    </div>
  );
}
