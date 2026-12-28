import type { Metadata } from "next";
import { QuoteEstimator } from "@/components/public/quote-estimator";

export const metadata: Metadata = { title: "Cost Estimator" };

export default function ClientEstimatorPage() {
  return <QuoteEstimator signedIn />;
}
