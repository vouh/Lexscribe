"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";
import { MediaPlayer } from "@/features/editor/media-player";
import { formatMs } from "@/features/editor/time";
import { useResource } from "@/lib/api/use-resource";
import { adminApi } from "@/lib/api/admin";
import { errorMessage } from "@/lib/api/worker";

export function AdminProofreadingReview({ taskId }: { taskId: string }) {
  const router = useRouter();
  const { data, error, loading, reload } = useResource(() => adminApi.taskWorkspace(taskId), [taskId]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function finalize(approve: boolean) {
    setBusy(true);
    setMessage(null);
    try {
      await adminApi.finalizeProofreading(taskId, approve);
      router.push("/admin/tasks");
    } catch (cause) {
      setMessage(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <LoadingCard rows={6} />;
  if (error || !data) return <ErrorCard error={error} onRetry={reload} />;

  const speakerNames = new Map(data.speakers.map((speaker) => [speaker.id, speaker.display_name || `Speaker ${speaker.label}`]));

  return (
    <div className="w-full space-y-5">
      <Link href="/admin/tasks" className="inline-flex items-center gap-2 text-sm font-semibold text-violet hover:underline">
        <ArrowLeft className="size-4" /> Back to tasks
      </Link>
      <header>
        <p className="font-mono text-xs text-muted">{data.assignment.order.reference}</p>
        <h1 className="mt-1 font-display text-2xl font-semibold text-navy">
          Final review · {data.assignment.order.matter_name || data.assignment.order.reference}
        </h1>
        <p className="mt-1 text-sm text-muted">Review the proofread transcript and audio before approving it. You push it to the client from the task afterwards.</p>
      </header>

      <InlineError message={message} />

      <MediaPlayer
        media={data.media}
        onTime={() => undefined}
        title={data.assignment.order.matter_name || data.assignment.order.reference}
      />

      <Card>
        <h2 className="mb-3 font-display text-lg font-semibold text-navy">Proofread transcript</h2>
        {data.segments.length ? (
          <ol className="divide-y divide-line-neutral">
            {data.segments.map((segment) => (
              <li key={segment.id} className="flex gap-4 py-3 text-sm">
                <span className="shrink-0 font-mono text-xs text-muted">{formatMs(segment.start_ms)}</span>
                <p className="text-navy">
                  {segment.speaker_id && <strong className="mr-2">{speakerNames.get(segment.speaker_id)}</strong>}
                  {segment.text}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted">No transcript segments are available.</p>
        )}
      </Card>

      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="secondary" disabled={busy} onClick={() => void finalize(false)}>
          Return to proofreading
        </Button>
        <Button disabled={busy} onClick={() => void finalize(true)}>
          {busy ? "Saving…" : "Approve transcript"}
        </Button>
      </div>
    </div>
  );
}
