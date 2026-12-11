import type { ReactNode } from "react";
import { PublicFooter, PublicHeader } from "@/components/layout/public-site";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return <><PublicHeader />{children}<PublicFooter /></>;
}
