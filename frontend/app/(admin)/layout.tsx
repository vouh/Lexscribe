import { AdminAuthGate } from "@/components/auth/admin-auth-gate";

// Admin Dashboard — Owner: Dev 1 (Ndung'u). Demo login gate enabled until Cognito/Auth0 is wired.
export default function AdminLayout({ children }: LayoutProps<"/">) {
  return <AdminAuthGate>{children}</AdminAuthGate>;
}
