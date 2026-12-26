"use client";

import { useSearchParams } from "next/navigation";
import { QuoteEstimator } from "./quote-estimator";

export function EstimatorFromQuery() {
  const params = useSearchParams();
  const format = params.get("format") ?? "texas-ufm";
  return <QuoteEstimator key={format} initialFormat={format} />;
}
