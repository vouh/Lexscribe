import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import { formatDuration } from "@/lib/utils";
import { statusMeta, transcriptTypeLabel, type Assignment } from "@/lib/mock/worker";

const dateFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/Chicago",
});

export function AssignmentsTable({ rows }: { rows: Assignment[] }) {
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="bg-[#F6F4EF] text-navy">
          <tr>
            {["Order", "Case / Format", "Role", "Audio", "Low-conf.", "Status", "Due (CT)", ""].map((h) => (
              <th key={h} scope="col" className="px-5 py-3 font-semibold first:pl-5">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id} className="border-t border-line-neutral text-navy hover:bg-cream/50">
              <td className="px-5 py-3 font-mono text-[13px] font-medium">
                <span className="flex items-center gap-1.5">
                  {a.orderRef}
                  {a.sensitive && (
                    <ShieldAlert className="size-4 text-terracotta" aria-label="Contains sensitive data" />
                  )}
                </span>
              </td>
              <td className="px-5 py-3">
                <span className="block">{a.caseType}</span>
                <span className="text-xs text-muted">{transcriptTypeLabel[a.transcriptType]}</span>
              </td>
              <td className="px-5 py-3 capitalize">{a.role}</td>
              <td className="px-5 py-3">{formatDuration(a.audioSeconds)}</td>
              <td className="px-5 py-3">
                <span className={a.lowConfidenceSegments > 15 ? "font-semibold text-terracotta" : ""}>
                  {a.lowConfidenceSegments}
                </span>
              </td>
              <td className="px-5 py-3">
                <Badge tone={statusMeta[a.status].tone}>{statusMeta[a.status].label}</Badge>
              </td>
              <td className="px-5 py-3 whitespace-nowrap">{dateFmt.format(new Date(a.dueAt))}</td>
              <td className="px-5 py-3 text-right">
                <AssignmentAction a={a} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AssignmentAction({ a }: { a: Assignment }) {
  const cls = "text-sm font-semibold text-violet hover:underline whitespace-nowrap";
  switch (a.status) {
    case "offered":
      // TODO(api): POST /api/v1/worker/assignments/{id}/accept
      return <button className={cls}>Accept</button>;
    case "in_progress":
    case "returned":
      return (
        <Link href={`/worker/workspace?assignment=${a.id}`} className={cls}>
          Open editor
        </Link>
      );
    default:
      return <span className="text-muted">—</span>;
  }
}
