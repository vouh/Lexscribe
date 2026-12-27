"use client";

import { PublicIcon } from "./icons";

import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { api, ApiError } from "@/lib/api/client";

const topics = ["Transcription", "Proofreading", "Existing order", "Confidentiality", "Other"];

export function ContactForm() {
  const params = useSearchParams();
  const initialTopic = params.get("topic") ?? "";
  const [topic, setTopic] = useState(topics.includes(initialTopic) ? initialTopic : "Transcription");
  const [message, setMessage] = useState(() => {
    const format = params.get("format");
    const minutes = params.get("minutes");
    const estimate = params.get("estimate");
    const turnaround = params.get("turnaround");
    if (!format) return "";
    const details = [`I would like to discuss a ${format.slice(0, 80)} transcript.`];
    if (minutes) details.push(`Audio length: ${minutes.slice(0, 20)} minutes.`);
    if (turnaround) details.push(`Turnaround: ${turnaround.slice(0, 40)}.`);
    if (estimate) details.push(`Estimated transcription cost: ${estimate.slice(0, 30)} USD.`);
    if (params.get("redacted") === "yes") details.push("I also need a redacted filing copy.");
    return details.join("\n");
  });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    if (!name || message.trim().length < 10) {
      setError("Enter your name and a message of at least 10 characters.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api<{ ok: boolean }>("/public/contact", {
        method: "POST",
        body: JSON.stringify({
          name,
          email,
          firm: String(form.get("firm") ?? "").trim(),
          topic,
          message: message.trim(),
          website: String(form.get("website") ?? ""),
        }),
      });
      setSent(true);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 429
          ? "Too many messages. Please try again in a few minutes."
          : err instanceof ApiError && err.status === 422
            ? "Check your details and make sure your email address is valid."
            : "Your message could not be sent. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="ls-panel ls-contactSuccess" role="status">
        <CheckCircle2 className="size-10" aria-hidden />
        <h2>Message received</h2>
        <p>Thank you for contacting LexScribe Solutions. Our team will respond to the email address you provided.</p>
        <button type="button" className="ls-primary" onClick={() => { setMessage(""); setSent(false); }}>
          Send another message
        </button>
      </div>
    );
  }

  return (
    <form className="ls-panel ls-form" onSubmit={submit}>
      <h2>Send us a message</h2>
      <div className="ls-formGrid">
        <label className="ls-field">
          Full name
          <input name="name" autoComplete="name" required maxLength={120} />
        </label>
        <label className="ls-field">
          Email address
          <input name="email" type="email" autoComplete="email" required maxLength={254} />
        </label>
        <label className="ls-field">
          Firm or organization (optional)
          <input name="firm" autoComplete="organization" maxLength={160} />
        </label>
        <label className="ls-field">
          Topic
          <select name="topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
            {topics.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        <label className="ls-field ls-full">
          Message
          <textarea
            name="message"
            rows={7}
            required
            minLength={10}
            maxLength={5000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </label>
      </div>
      <div hidden aria-hidden="true">
        <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <p className="ls-note">Please upload confidential recordings and case documents through the secure client portal.</p>
      {error && <p className="ls-error" role="alert">{error}</p>}
      <button type="submit" className="ls-primary ls-submit" disabled={busy}>
        <PublicIcon name="send" className="size-4" /> {busy ? "Sending…" : "Send Message"}
      </button>
    </form>
  );
}
