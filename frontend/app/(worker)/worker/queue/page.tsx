import { redirect } from "next/navigation";

export default function JobQueuePage() {
  redirect("/worker/tasks");
}
