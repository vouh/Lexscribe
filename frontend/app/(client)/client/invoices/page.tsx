import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { InvoicesTable } from "@/features/client/invoices-table";

export const metadata: Metadata = { title: "Invoices & Payments" };

export default function ClientInvoicesPage() {
  return <><PageHeader eyebrow="Client Dashboard" title="Invoices & payments" description="Review invoice phases, payment status, and available invoice downloads." /><InvoicesTable /></>;
}
