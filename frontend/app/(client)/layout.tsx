import { ClientAuthGate } from "@/components/auth/client-auth-gate";

// Client Dashboard — Owner: Dev 1 (Ndung'u). Signed-in client accounts only.
export default function ClientLayout({ children }: LayoutProps<"/">) {
  return <ClientAuthGate>{children}</ClientAuthGate>;
}
