import type { Metadata } from "next";
import { ResourceLibrary } from "@/components/resources/resource-library";

export const metadata: Metadata = { title: "Client Resources" };

export default function ClientResourcesPage() {
  return <ResourceLibrary audience="client" />;
}
