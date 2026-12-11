import { AdminAuthGate } from "@/components/auth/admin-auth-gate";

// The demo auth gate checks sessionStorage on the client before rendering the dashboard.
// Admin navigation is therefore allowed to block while that session check completes.
export const instant = false;

// Admin Dashboard — Owner: Dev 1 (Ndung'u). Demo login gate enabled until Cognito/Auth0 is wired.
export default function AdminLayout({ children }: LayoutProps<"/">) {
  return <AdminAuthGate>{children}</AdminAuthGate>;
}
