import type { Metadata } from "next";
import Link from "next/link";
import { FilePlus2 } from "lucide-react";
import { PageHeader } from "@/components/ui/primitives";
import { OrdersTable } from "@/features/client/orders-table";

export const metadata: Metadata = { title: "My Orders" };

export default function ClientOrdersPage() {
  return <>
    <PageHeader eyebrow="Client Dashboard" title="My orders" description="Track the status, deadline, and delivery details for each matter." action={<Link href="/client/new-order" className="inline-flex items-center gap-2 rounded-btn bg-amber px-4 py-3 text-sm font-bold text-navy hover:bg-amber-hover"><FilePlus2 className="size-4" /> New order</Link>} />
    <div className="mb-5 rounded-xl border border-info/20 bg-info-tint/60 px-4 py-3 text-sm text-navy-soft"><strong className="text-navy">Sample data:</strong> these order records are for the UI preview.</div>
    <OrdersTable />
  </>;
}
