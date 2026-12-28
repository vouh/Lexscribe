import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Quotes" };

export default function ClientEstimatorPage() {
  return <Card className="space-y-3 text-sm text-navy">
    <p>Our team reviews your files and sends an invoice with your confirmed quote.</p>
    <p>Pay 50% before work starts and the remaining 50% when your transcript is ready.</p>
    <Link href="/client/orders?new=1" className="font-semibold text-violet">New order</Link>
  </Card>;
}
