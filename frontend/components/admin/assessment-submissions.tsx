"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { practicalApi, type SubmissionDetail } from "@/lib/api/assessment-practical";
import { useResource } from "@/lib/api/use-resource";
import { ASSESSMENT_KINDS } from "@/lib/api/admin";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { DataTable, inputClass } from "@/components/ui/data-table";
import { DashboardModal } from "@/components/ui/dashboard-modal";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { MediaPlayer } from "@/features/editor/media-player";
import { dateTime, FORMAT_LABEL } from "@/lib/order-labels";
import { errorMessage } from "@/lib/api/worker";

export function AssessmentSubmissions() {
  const { data, loading, error, reload } = useResource(practicalApi.scores);
  const [selected, setSelected] = useState<string | null>(null);
  const status = useSearchParams().get("status") ?? "";
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  const rows = data.filter((row) => !status || row.status === status);
  return <div className="space-y-4">
    <Card>{!rows.length ? <p className="py-6 text-sm text-muted">No submissions</p> : <DataTable headers={["Assessment", "Expert", "Submitted", "Score", "Status", ""]}>
      {rows.map((row) => <tr key={row.result_id}>
        <td><span className="block font-semibold">{row.title}</span><span className="text-xs text-muted">{ASSESSMENT_KINDS[row.kind as keyof typeof ASSESSMENT_KINDS] ?? row.kind}</span></td>
        <td>{row.worker_display_name}</td><td className="text-xs text-muted">{row.completed_at ? dateTime(row.completed_at) : "—"}</td>
        <td>{row.score_pct === null ? "—" : `${row.score_pct}%`}</td>
        <td><Badge tone={row.status === "pending_review" ? "warning" : row.passed ? "success" : "error"}>{row.status === "pending_review" ? "Awaiting marking" : row.passed ? "Passed" : "Not passed"}</Badge></td>
        <td>{row.kind !== "mcq" && <Button variant="secondary" className="px-3 py-1.5" onClick={() => setSelected(row.result_id)}>{row.status === "pending_review" ? "Mark" : "View"}</Button>}</td>
      </tr>)}
    </DataTable>}</Card>
    {selected && <DashboardModal title="Assessment submission" wide onClose={() => setSelected(null)}><Submission id={selected} onSaved={() => { setSelected(null); reload(); }} /></DashboardModal>}
  </div>;
}

function Submission({ id, onSaved }: { id: string; onSaved: () => void }) {
  const { data, error, loading, reload } = useResource(() => practicalApi.submission(id), [id]);
  if (loading && !data) return <LoadingCard rows={5} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;
  return <MarkingForm key={id} data={data} onSaved={onSaved} />;
}

function MarkingForm({ data, onSaved }: { data: SubmissionDetail; onSaved: () => void }) {
  const [marks, setMarks] = useState<Record<string, string>>(() => Object.fromEntries(data.questions.map((question) => [question.id, question.earned_marks === null ? "" : String(question.earned_marks)])));
  const [rubric,setRubric]=useState<Record<string,string>>({}),[critical,setCritical]=useState("");
  const [feedback, setFeedback] = useState(data.result.feedback ?? "");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const graded = data.result.status === "graded";
  return <form className="space-y-5" onSubmit={async (event) => {
    event.preventDefault(); setBusy(true); setFailure(null);
    try { await practicalApi.grade(data.result.id, marks, feedback, rubric, critical.split("\n").filter(Boolean)); onSaved(); }
    catch (cause) { setFailure(errorMessage(cause)); }
    finally { setBusy(false); }
  }}>
    <div><h3 className="font-semibold text-navy">{data.result.title_snapshot}</h3><p className="text-sm text-muted">{data.worker} · Attempt {data.result.attempt_count}</p></div>
    {data.questions.map((question, index) => <section key={question.id} className="space-y-3 rounded-btn border border-line p-4 text-sm text-navy">
      <h4 className="font-semibold">{index + 1}. {question.prompt}</h4>
      {question.audio && <MediaPlayer media={question.audio} onTime={() => undefined} title={`Question ${index + 1}`} />}
      {question.details.transcript_type && question.audio && <p className="text-xs text-muted">{FORMAT_LABEL[question.details.transcript_type] ?? question.details.transcript_type}</p>}
      <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-btn bg-cream p-3 font-mono text-sm">{question.answer}</pre>
      {question.details.reference_answer && <details className="text-xs"><summary className="cursor-pointer font-semibold">Marking guide</summary><p className="mt-2 whitespace-pre-wrap">{question.details.reference_answer}</p></details>}
      {question.details.starter_text && <details className="text-xs"><summary className="cursor-pointer font-semibold">Original transcript</summary><p className="mt-2 whitespace-pre-wrap font-mono">{question.details.starter_text}</p></details>}
      <label className="block max-w-40">Marks / {question.marks}<input required type="number" min={0} max={question.marks} step="0.01" disabled={busy || graded} value={marks[question.id]} onChange={(event) => setMarks((current) => ({ ...current, [question.id]: event.target.value }))} className={inputClass} /></label>
    </section>)}
    {data.result.assessment_type === "audio" && !graded && <fieldset className="grid gap-3 sm:grid-cols-5"><legend className="mb-2 text-sm font-semibold">Practical rubric</legend>{["accuracy","formatting","speaker_identification","timing","verification"].map(key=><label key={key} className="text-xs capitalize">{key.replaceAll('_',' ')}<input required type="number" min={0} max={100} value={rubric[key]??''} onChange={e=>setRubric(old=>({...old,[key]:e.target.value}))} className={inputClass}/></label>)}</fieldset>}
    {!graded && <label className="block text-sm">Critical findings<textarea value={critical} onChange={e=>setCritical(e.target.value)} placeholder="One finding per line" className={inputClass}/></label>}
    <label className="block text-sm text-navy">Feedback<textarea rows={3} maxLength={5000} disabled={busy || graded} value={feedback} onChange={(event) => setFeedback(event.target.value)} className={inputClass} /></label>
    <InlineError message={failure} />
    {!graded && <div className="flex justify-end"><Button disabled={busy}>{busy ? "Saving..." : "Save marks"}</Button></div>}
  </form>;
}
