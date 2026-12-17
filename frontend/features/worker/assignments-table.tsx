import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import { formatDuration } from "@/lib/utils";
import type { WorkerAssignment } from "@/lib/api/worker";

const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" });

export function AssignmentsTable({ rows, busyId, onAccept }: { rows: WorkerAssignment[]; busyId: string; onAccept: (assignment: WorkerAssignment) => void }) {
  if (rows.length === 0) return <p className="py-10 text-center text-sm text-muted">No assignments are available for your current qualifications.</p>;
  return <div className="-mx-5 overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-skeleton text-navy"><tr>{["Order", "Case / Format", "Role", "Audio", "Low-conf.", "Status", "Due (CT)", ""].map((heading) => <th key={heading} scope="col" className="px-5 py-3 font-semibold">{heading}</th>)}</tr></thead><tbody>{rows.map((assignment) => <tr key={assignment.assignment_id} className="border-t border-line-neutral text-navy hover:bg-cream/50"><td className="px-5 py-3 font-mono text-[13px] font-medium"><span className="flex items-center gap-1.5">{assignment.order_id}{assignment.contains_sensitive_data && <ShieldAlert className="size-4 text-terracotta" aria-label="Contains sensitive data" />}</span></td><td className="px-5 py-3"><span className="block">{assignment.matter_name}</span><span className="text-xs text-muted">{assignment.service_label}</span></td><td className="px-5 py-3 capitalize">{assignment.role.replaceAll("_", " ")}</td><td className="px-5 py-3">{formatDuration(assignment.audio_duration_seconds)}</td><td className="px-5 py-3">{assignment.low_confidence_segments}</td><td className="px-5 py-3"><Badge tone={statusTone(assignment.status)}>{assignment.status.replaceAll("_", " ")}</Badge></td><td className="whitespace-nowrap px-5 py-3">{formatDue(assignment.due_at)}</td><td className="px-5 py-3 text-right"><AssignmentAction assignment={assignment} busy={busyId === assignment.assignment_id} onAccept={onAccept} /></td></tr>)}</tbody></table></div>;
}

function AssignmentAction({ assignment, busy, onAccept }: { assignment: WorkerAssignment; busy: boolean; onAccept: (assignment: WorkerAssignment) => void }) {
  const cls = "whitespace-nowrap text-sm font-semibold text-violet hover:underline";
  if (assignment.status === "offered") return <button type="button" disabled={busy} onClick={() => onAccept(assignment)} className={`${cls} disabled:opacity-50`}>{busy ? "Accepting…" : "Accept"}</button>;
  if (["accepted", "in_progress", "returned"].includes(assignment.status)) return <Link href={`/worker/workspace?assignment=${encodeURIComponent(assignment.assignment_id)}`} className={cls}>Open editor</Link>;
  return <span className="text-muted">—</span>;
}

function statusTone(status: string): "success" | "warning" | "error" | "info" | "neutral" {
  if (status === "offered") return "warning";
  if (status === "in_progress" || status === "returned") return "info";
  if (status === "complete") return "success";
  return "neutral";
}
function formatDue(value: string) { const date = new Date(value); return Number.isNaN(date.getTime()) ? "Not set" : dateFmt.format(date); }
