import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginView } from "@/components/auth/login-view";

export const metadata: Metadata = { title: "Sign in" };

// Single sign-in for all roles; redirects to the dashboard for the account's role (POST /api/v1/public/login).
export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <LoginView />
    </Suspense>
  );
}
