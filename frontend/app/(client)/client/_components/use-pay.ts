import { useEffect, useState } from "react";
import { productionApi } from "@/lib/api/production";
import { errorMessage } from "@/lib/api/worker";

/** Opens the payment page for an order: Stripe Checkout, or the test page while payments are simulated. */
export function usePay() {
  const [paying, setPaying] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // Going back from Stripe can restore this page as it was, with the button still busy.
  useEffect(() => {
    const back = (e: PageTransitionEvent) => { if (e.persisted) setPaying(null); };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  async function pay(id: string) {
    setPaying(id); setFailure(null);
    try { window.location.assign((await productionApi.checkout(id)).url); }
    catch (e) { setFailure(errorMessage(e)); setPaying(null); }
  }
  return { pay, paying, failure };
}
