"use client";

import { useState, type FormEvent } from "react";
import { Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { InlineError } from "@/components/ui/states";
import { Modal } from "@/components/ui/modal";
import { inputClass } from "@/components/ui/data-table";
import { adminApi, type WorkerReviews } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { errorMessage } from "@/lib/api/worker";
import { dateTime } from "@/lib/order-labels";
import { cn } from "@/lib/utils";

const WORDS = ["Poor", "Below standard", "Good", "Very good", "Excellent"];

export function Stars({ value }: { value: number }) {
  return (
    <span role="img" aria-label={`${value} out of 5 stars`} className="inline-flex">
      {WORDS.map((word, i) => <Star key={word} aria-hidden className={cn("size-4", i < Math.round(value) ? "fill-amber text-amber" : "text-muted")} />)}
    </span>
  );
}

/** Rate one worker and see earlier reviews. */
export function WorkerReviewDialog({ worker, onClose, onChanged }: { worker: { id: string; name: string }; onClose: () => void; onChanged?: () => void }) {
  const { data, error, loading, reload } = useResource(() => adminApi.workerReviews());
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const reviews: WorkerReviews["reviews"] = data?.find((row) => row.id === worker.id)?.reviews ?? [];

  async function run(work: () => Promise<unknown>) {
    setBusy(true); setFailure(null); setSaved(false);
    try { await work(); reload(); onChanged?.(); return true; }
    catch (e) { setFailure(errorMessage(e)); return false; }
    finally { setBusy(false); }
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!stars) { setFailure("Choose a star rating first."); return; }
    if (await run(() => adminApi.reviewWorker(worker.id, stars, comment.trim()))) { setStars(0); setComment(""); setSaved(true); }
  }

  return (
    <Modal title={`Review ${worker.name}`} subtitle="Only admins see these reviews." onClose={onClose}>
      <form onSubmit={save} className="space-y-4 text-sm">
        <fieldset>
          <legend className="font-semibold">Rating</legend>
          <div className="mt-1 flex items-center gap-1">
            {WORDS.map((word, i) => (
              <label key={word} title={word} className="cursor-pointer rounded-btn p-1 focus-within:outline-2 focus-within:outline-violet">
                <input type="radio" name="stars" value={i + 1} checked={stars === i + 1} onChange={() => setStars(i + 1)} className="sr-only" aria-label={`${i + 1} of 5, ${word}`} />
                <Star aria-hidden className={cn("size-7", i < stars ? "fill-amber text-amber" : "text-muted")} />
              </label>
            ))}
            {stars > 0 && <span className="ml-2 text-muted">{WORDS[stars - 1]}</span>}
          </div>
        </fieldset>
        <label className="block font-semibold">Comment (optional)<textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} rows={3} className={`${inputClass} font-normal`} /></label>
        <InlineError message={failure} />
        <div className="flex items-center gap-3"><Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save review"}</Button>{saved && <span role="status" className="text-success-ink">Saved</span>}</div>
      </form>
      <h3 className="mt-6 border-t border-line-neutral pt-4 text-sm font-semibold">Earlier reviews</h3>
      {error ? <InlineError message={errorMessage(error)} /> : loading && !data ? <p className="mt-2 text-sm text-muted">Loading…</p> : reviews.length === 0 ? <p className="mt-2 text-sm text-muted">No reviews yet.</p> : (
        <ul className="divide-y divide-line-neutral text-sm">
          {reviews.map((review) => (
            <li key={review.id} className="py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Stars value={review.stars} /><span className="text-xs text-muted">{review.by} · {dateTime(review.created_at)}</span>
                <span className="ml-auto flex items-center gap-2 text-xs font-semibold">
                  {removing === review.id ? <>
                    <button type="button" disabled={busy} className="text-terracotta" onClick={() => void run(() => adminApi.removeWorkerReview(review.id)).then(() => setRemoving(null))}>Delete this review</button>
                    <button type="button" className="text-muted" onClick={() => setRemoving(null)}>Keep</button>
                  </> : <button type="button" aria-label={`Delete the review from ${dateTime(review.created_at)}`} onClick={() => setRemoving(review.id)} className="rounded-btn p-1 text-muted hover:text-terracotta"><Trash2 className="size-4" aria-hidden /></button>}
                </span>
              </div>
              {review.comment && <p className="mt-1 break-words whitespace-pre-wrap">{review.comment}</p>}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
