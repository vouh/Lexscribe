import type { Metadata } from "next";
import Link from "next/link";
import {
  BookOpen,
  Keyboard,
  LifeBuoy,
  MessageSquareText,
  PenLine,
  ShieldAlert,
} from "lucide-react";
import { Card, CardTitle, PageHeader } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Help & Support" };

/**
 * Worker help — escalation path and onboarding guidance from the ops plan / Func Spec.
 * Escalation: worker → reviewer → QA lead → operations manager.
 */
const guides = [
  {
    href: "/worker/workspace#shortcuts",
    icon: Keyboard,
    title: "Player shortcuts",
    body: "Play/pause, rewind and speed controls for the synchronized media player.",
  },
  {
    href: "/worker/glossary",
    icon: BookOpen,
    title: "Matter glossary",
    body: "Use confirmed spellings of names, places and exhibits for each assigned order.",
  },
  {
    href: "/worker/workspace",
    icon: PenLine,
    title: "Transcript editor",
    body: "Verify the AI draft, tag sensitive data, and submit for independent QA.",
  },
  {
    href: "/worker/qa-feedback",
    icon: MessageSquareText,
    title: "QA feedback",
    body: "Review scores and error categories so you can correct patterns before the next job.",
  },
];

export default function WorkerHelpPage() {
  return (
    <>
      <PageHeader
        eyebrow="Worker Dashboard"
        title="Help & Support"
        description="Shortcuts, formatting guidance and how to escalate a blocked assignment."
      />

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardTitle>Worker guides</CardTitle>
          <ul className="grid gap-3 sm:grid-cols-2">
            {guides.map(({ href, icon: Icon, title, body }) => (
              <li key={href + title}>
                <Link
                  href={href}
                  className="flex h-full flex-col gap-2 rounded-tile bg-cream px-4 py-4 text-navy transition-colors hover:bg-cream-2"
                >
                  <Icon className="size-5 text-amber" strokeWidth={1.8} aria-hidden />
                  <span className="text-sm font-semibold">{title}</span>
                  <span className="text-xs text-navy-soft">{body}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardTitle>
            <span className="inline-flex items-center gap-2">
              <LifeBuoy className="size-5 text-amber" strokeWidth={1.8} aria-hidden />
              Escalation
            </span>
          </CardTitle>
          <p className="text-sm text-navy-soft">
            If audio quality, clearance, or a critical redaction issue blocks delivery, escalate in this order
            (ops plan §07):
          </p>
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-navy">
            <li>Your assigned reviewer / proofreader</li>
            <li>QA lead</li>
            <li>Operations manager</li>
          </ol>
          <p className="mt-4 rounded-btn bg-cream px-4 py-3 text-sm text-navy-soft">
            Do not email original recordings or unredacted transcript content. Use the portal so access stays
            assignment-scoped and audited.
          </p>
        </Card>

        <Card className="lg:col-span-2">
          <CardTitle>
            <span className="inline-flex items-center gap-2">
              <ShieldAlert className="size-5 text-amber" strokeWidth={1.8} aria-hidden />
              Formatting & confidentiality
            </span>
          </CardTitle>
          <div className="grid gap-4 text-sm text-navy-soft md:grid-cols-2">
            <p>
              Texas UFM, Federal and Plain Verbatim rules are enforced by the rule engine and 25-line linter.
              Follow true/clean verbatim mode guidance shown in the editor for each assignment.
            </p>
            <p>
              Tag sensitive data in place — never delete it silently. Certified (CSR) jobs are only offered when
              your profile shows verified CSR eligibility.
            </p>
          </div>
          <Link
            href="/worker/profile"
            className="mt-4 inline-flex text-sm font-semibold text-violet hover:underline"
          >
            Check Qualifications & CSR
          </Link>
        </Card>
      </div>
    </>
  );
}
