"use client";

import { useState } from "react";
import { practicalApi, type AssessmentAudio } from "@/lib/api/assessment-practical";
import { putUpload } from "@/lib/api/production";
import { useResource } from "@/lib/api/use-resource";
import { MediaPlayer } from "@/features/editor/media-player";
import { InlineError } from "@/components/ui/states";
import { errorMessage } from "@/lib/api/worker";

export function AssessmentAudioInput({ setId, audioId, onUploaded, onBusy }: {
  setId: string; audioId: string | null; onUploaded: (id: string) => void; onBusy: (busy: boolean) => void;
}) {
  const resource = useResource(() => audioId ? practicalApi.audio(setId, audioId) : Promise.resolve(null), [setId, audioId]);
  const [audio, setAudio] = useState<AssessmentAudio | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  async function check(id: string) {
    const verified = await practicalApi.checkAudio(setId, id);
    if (verified.scan_status !== "clean") throw new Error("The recording failed its security check. Choose a clean file.");
    setAudio(verified); onUploaded(verified.id); setPendingId(null);
  }
  const preview = audio?.id === audioId ? audio : resource.data;
  return <div className="space-y-3">
    <label className="block">Recording<input type="file" accept=".mp3,.wav,.m4a,.ogg,.webm,.mp4" disabled={busy}
      className="mt-1 block w-full rounded-btn border border-line bg-surface px-3 py-2"
      onChange={async (event) => {
        const file = event.target.files?.[0]; event.target.value = "";
        if (!file) return;
        setBusy(true); onBusy(true); setFailure(null); setProgress(0); setPendingId(null);
        try {
          const signed = await practicalApi.startAudio(setId, file);
          await putUpload(signed.url, signed.headers, file, setProgress);
          setPendingId(signed.id);
          await check(signed.id);
        } catch (cause) { setFailure(errorMessage(cause)); }
        finally { setBusy(false); onBusy(false); }
      }} /></label>
    {busy && <div role="status"><span className="text-xs text-muted">{progress < 100 ? `Uploading ${progress}%` : "Checking recording..."}</span><progress max={100} value={progress} className="block h-1.5 w-full accent-amber" /></div>}
    <InlineError message={failure} />
    {!!resource.error && <button type="button" onClick={resource.reload} className="text-xs text-violet">Retry audio preview</button>}
    {pendingId && !busy && <button type="button" className="text-xs font-semibold text-violet" onClick={async () => {
      setBusy(true); onBusy(true); setFailure(null);
      try { await check(pendingId); } catch (cause) { setFailure(errorMessage(cause)); } finally { setBusy(false); onBusy(false); }
    }}>Retry security check</button>}
    {preview && <MediaPlayer media={preview} onTime={() => undefined} title={preview.filename} />}
  </div>;
}
