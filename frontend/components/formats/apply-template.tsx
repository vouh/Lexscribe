"use client";

import { useState } from "react";
import { LayoutTemplate } from "lucide-react";
import { DashboardModal } from "@/components/ui/dashboard-modal";
import { Button } from "@/components/ui/primitives";
import { useCan } from "@/lib/auth/access";
import { TemplateStudio } from "./template-studio";

/** Opens the template engine for one finished transcript. */
export function ApplyTemplate({ orderId, onApplied, className }: { orderId: string; onApplied: () => void; className?: string }) {
  const can = useCan();
  const [open, setOpen] = useState(false);
  if (!can("orders.edit", "qa.approve")) return null;
  return <>
    <Button type="button" variant="secondary" className={className} onClick={() => setOpen(true)}><LayoutTemplate className="size-4" aria-hidden />Apply template</Button>
    {open && <DashboardModal wide title="Apply template" onClose={() => setOpen(false)}>
      <TemplateStudio orderId={orderId} onCancel={() => setOpen(false)} onApplied={() => { setOpen(false); onApplied(); }} />
    </DashboardModal>}
  </>;
}
