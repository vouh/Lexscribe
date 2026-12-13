import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { WalletView } from "@/app/(worker)/worker/_components/wallet-view";

export const metadata: Metadata = { title: "Wallet" };

export default function WalletPage() {
  return (
    <>
      <PageHeader
        eyebrow="Worker Dashboard"
        title="Wallet & Payments"
        description="Settled balance from payable earnings, adjustments and payouts."
      />
      <WalletView />
    </>
  );
}
