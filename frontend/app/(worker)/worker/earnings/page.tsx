import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { EarningsView } from "@/app/(worker)/worker/_components/earnings-view";
import { WalletView } from "@/app/(worker)/worker/_components/wallet-view";

export const metadata: Metadata = { title: "Earnings" };

// Data: GET /api/v1/worker/earnings — read-only view of this worker's payroll_records.
export default function Page() {
  return (
    <>
      <PageHeader
        eyebrow="Worker Dashboard"
        title="Earnings"
        description="Track your pay, wallet balance, and payment transactions in one place."
      />
      <div className="space-y-10">
        <section aria-label="Earnings summary">
          <EarningsView />
        </section>
        <section aria-label="Wallet and payment history">
          <WalletView />
        </section>
      </div>
    </>
  );
}
