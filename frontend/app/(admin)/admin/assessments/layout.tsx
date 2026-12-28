import type { ReactNode } from "react";
import { AssessmentsHeader } from "./_components/assessments-header";

export default function AssessmentsLayout({ children }: { children: ReactNode }) {
  return <><AssessmentsHeader />{children}</>;
}
