import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { PublicIcon } from "@/components/public/icons";

import { Lock } from "lucide-react";
import { PublicPage, LoginButton } from "@/components/public/public-shell";
import { ContactForm } from "@/components/public/contact-form";

export const metadata: Metadata = { title: "Contact Us" };

export default function ContactPage() {
  return (
    <PublicPage
      eyebrow="Contact Us"
      title="Contact LexScribe Solutions"
      description="Tell us about your transcription or proofreading needs, or ask a question about an existing order."
      image="/landing/team-recreated.webp"
    >
      <div className="ls-contactGrid">
        <Suspense fallback={<div className="ls-panel">Loading contact form…</div>}>
          <ContactForm />
        </Suspense>
        <aside className="ls-stack">
          <section className="ls-panel ls-panelDark">
            <h2>Ready to order?</h2>
            <p>Sign in to the client portal to upload confidential media and manage your orders.</p>
            <LoginButton><Lock className="size-4" aria-hidden /> Sign In to Client Portal</LoginButton>
          </section>
          <section className="ls-panel">
            <h2>Estimate your cost</h2>
            <p>Get an estimated price and delivery time based on your recording and turnaround needs.</p>
            <Link href="/estimator" className="ls-more"><PublicIcon name="calculator" className="size-4" /> Open the estimator</Link>
          </section>
        </aside>
      </div>
    </PublicPage>
  );
}
