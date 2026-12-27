import { AdminAuthGate } from "@/components/auth/admin-auth-gate";

// Admin Dashboard — Owner: Dev 1 (Ndung'u). Super admins and admins only.
export default function AdminLayout({ children }: LayoutProps<"/">) {
  return <AdminAuthGate>{children}</AdminAuthGate>;
}
