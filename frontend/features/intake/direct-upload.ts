import type { MediaUploadUrlResponse } from "@/lib/api/client";

/** Sends the file bytes directly to the short-lived storage URL, without API cookies. */
export function uploadFileToSignedUrl(
  file: File,
  ticket: MediaUploadUrlResponse,
  onProgress: (percentage: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    let target: URL;
    try {
      target = new URL(ticket.upload_url);
      if (target.protocol !== "https:") throw new Error("The upload link is not secure.");
      if (ticket.method !== "PUT") throw new Error("The upload service returned an unsupported method.");
      const expiresAt = Date.parse(ticket.expires_at);
      if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) throw new Error("The secure upload link has expired. Retry the file for a new link.");
    } catch (error) {
      reject(error instanceof Error ? error : new Error("The upload service returned an invalid link."));
      return;
    }

    const request = new XMLHttpRequest();
    request.open(ticket.method, target.href);
    request.withCredentials = false;
    for (const [name, value] of Object.entries(ticket.headers)) {
      request.setRequestHeader(name, value);
    }
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`Storage upload failed with status ${request.status}.`));
      }
    };
    request.onerror = () => reject(new Error("The storage upload failed. Check your connection and retry."));
    request.onabort = () => reject(new Error("The storage upload was interrupted. Retry the file."));
    request.send(file);
  });
}
