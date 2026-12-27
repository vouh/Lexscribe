/** Length of an audio or video file in seconds, read in the browser without uploading it. Null if it can't be read. */
export function recordingLength(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const media = document.createElement("video"); // plays audio files too
    const finish = (seconds: number | null) => {
      clearTimeout(timer);
      media.onloadedmetadata = media.ondurationchange = media.onerror = null;
      media.removeAttribute("src");
      URL.revokeObjectURL(url);
      resolve(seconds);
    };
    const timer = setTimeout(() => finish(null), 20_000);
    const check = () => {
      if (Number.isFinite(media.duration) && media.duration > 0) finish(media.duration);
    };
    media.preload = "metadata";
    media.onerror = () => finish(null);
    media.ondurationchange = check;
    media.onloadedmetadata = () => {
      // Browser-made WebM files don't state their length until the player jumps to the end.
      if (media.duration === Infinity) media.currentTime = 1e9;
      else check();
    };
    media.src = url;
  });
}

/** 75 becomes "1 min 15 s". Seconds matter for short recordings, and drop out past an hour. */
export function lengthLabel(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.round(seconds % 60);
  if (h) return `${h} h ${m} min`;
  return [m && `${m} min`, (s || !m) && `${s} s`].filter(Boolean).join(" ");
}
