"use client";

import { useState } from "react";
import { productionApi, type Quote } from "@/lib/api/production";
import { errorMessage } from "@/lib/api/worker";

export function useAcceptQuotation(onAccepted: () => void) {
  const [accepting, setAccepting] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  async function accept(orderId: string, quote: Quote) {
    setAccepting(orderId); setFailure(null);
    try { await productionApi.acceptQuotation(orderId, quote.id); onAccepted(); }
    catch (error) { setFailure(errorMessage(error)); onAccepted(); }
    finally { setAccepting(null); }
  }
  return { accept, accepting, failure };
}
