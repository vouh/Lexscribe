import type { Metadata } from "next";
import { Bell, Keyboard, ShieldCheck } from "lucide-react";
import { Card, CardTitle, PageHeader } from "@/components/ui/primitives";
import Link from "next/link";

export const metadata: Metadata = { title: "Settings" };

/**
 * Worker settings — SDD Area 3 calls out MFA plus deadlines/notifications.
 * MFA is owned by the identity provider; preferences here are portal-side.
 */
export default function WorkerSettingsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Worker Dashboard"
        title="Settings"
        description="Security, deadline alerts and editor preferences for your worker account."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle>
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="size-5 text-amber" strokeWidth={1.8} aria-hidden />
              Security & MFA
            </span>
          </CardTitle>
          <p className="text-sm text-navy-soft">
            Workers must use multi-factor authentication. MFA enrolment and recovery are managed by the
            LexScribe identity provider (Cognito/Auth0), not inside this dashboard.
          </p>
          <ul className="mt-4 space-y-2 text-sm text-navy">
            <li className="rounded-btn bg-cream px-4 py-3">Sign-in MFA: required for worker accounts</li>
            <li className="rounded-btn bg-cream px-4 py-3">Session recovery: use your IdP account settings</li>
          </ul>
        </Card>

        <Card>
          <CardTitle>
            <span className="inline-flex items-center gap-2">
              <Bell className="size-5 text-amber" strokeWidth={1.8} aria-hidden />
              Deadlines & notifications
            </span>
          </CardTitle>
          <p className="text-sm text-navy-soft">
            Assignment offers, due dates and revision requests are delivered by email (Resend) and will also
            appear in the top-bar notifications centre when that feed is connected.
          </p>
          <ul className="mt-4 space-y-2 text-sm text-navy">
            <li className="rounded-btn bg-cream px-4 py-3">New job offers matched to your clearance</li>
            <li className="rounded-btn bg-cream px-4 py-3">Deadline reminders for accepted assignments</li>
            <li className="rounded-btn bg-cream px-4 py-3">QA returns and rework requests</li>
          </ul>
        </Card>

        <Card className="lg:col-span-2">
          <CardTitle>
            <span className="inline-flex items-center gap-2">
              <Keyboard className="size-5 text-amber" strokeWidth={1.8} aria-hidden />
              Editor & player
            </span>
          </CardTitle>
          <p className="text-sm text-navy-soft">
            Playback shortcuts (play/pause, rewind, speed) live in the transcript workspace. Open an assignment
            to use them against the synchronized media player.
          </p>
          <Link
            href="/worker/workspace#shortcuts"
            className="mt-4 inline-flex text-sm font-semibold text-violet hover:underline"
          >
            Open player shortcuts in the Transcript Editor
          </Link>
        </Card>
      </div>
    </>
  );
}
