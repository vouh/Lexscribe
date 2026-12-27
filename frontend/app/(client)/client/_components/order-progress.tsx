import { Check } from "lucide-react";
import { CLIENT_STEPS, clientStatus } from "@/lib/order-labels";
import { cn } from "@/lib/utils";

/** The four stages a client sees, with the current one marked. */
export function OrderProgress({ status }: { status: string }) {
  const { step } = clientStatus(status);
  const done = step === CLIENT_STEPS.length - 1;
  return (
    <ol className="grid gap-3 sm:grid-cols-4" aria-label="Order progress">
      {CLIENT_STEPS.map((label, i) => {
        const complete = i < step || done;
        return (
          <li key={label} aria-current={i === step ? "step" : undefined} className={cn("border-t-4 pt-2 text-sm", complete ? "border-success text-navy" : i === step ? "border-amber font-semibold text-navy" : "border-line text-muted")}>
            <span className="flex items-center gap-1.5">{complete && <Check className="size-4 text-success" aria-label="Complete" />}{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
