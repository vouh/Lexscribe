import { redirect } from "next/navigation";

/** Legacy Help & Support URL — resources live at /worker/resources. */
export default function WorkerHelpRedirect() {
  redirect("/worker/resources");
}
