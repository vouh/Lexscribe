import type { Metadata } from "next";
import { Suspense } from "react";
import { GoogleReturn } from "@/components/auth/google-return";

export const metadata: Metadata = { title: "Sign in with Google" };

// Google sends people back here with a one-time code (POST /api/v1/public/google/finish).
export default function GoogleReturnPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <GoogleReturn />
    </Suspense>
  );
}
