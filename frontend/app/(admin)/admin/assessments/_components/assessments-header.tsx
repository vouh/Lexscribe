"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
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
  const show = useSearchParams().get("show");
  const [adding, setAdding] = useState(false);
  if (pathname !== HOME && pathname !== `${HOME}/scores`) return null;
  const current = pathname === HOME && (show === "compulsory" || show === "drafts") ? `${HOME}?show=${show}` : pathname;
  return (
    <div className="mb-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Assessment sections" className="flex w-fit max-w-full flex-wrap gap-1 rounded-btn border border-line bg-surface p-1">
          {TABS.map(({ label, href }) => (
            <Link key={href} href={href} aria-current={href === current ? "page" : undefined}
              className={cn("grow rounded-[7px] px-5 py-2.5 text-center text-sm font-semibold", href === current ? "bg-amber text-on-accent" : "text-navy hover:bg-cream")}>{label}</Link>
          ))}
        </nav>
        <Can need="assessments.edit"><Button onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden />New assessment</Button></Can>
      </div>
      {pathname !== HOME && <Link href={HOME} className="inline-flex items-center gap-2 rounded-btn border border-line bg-surface px-4 py-2 text-sm font-semibold text-navy hover:bg-cream"><ArrowLeft className="size-4" aria-hidden />Back to assessments</Link>}
      {adding && <NewAssessment onClose={() => setAdding(false)} />}
    </div>
  );
}
