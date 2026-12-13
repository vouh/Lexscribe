"use client";

import { FormEvent, use, useState } from "react";
import Link from "next/link";
import { PageHeader, Card, CardTitle, Button } from "@/components/ui/primitives";
import { adminApi } from "@/lib/api/admin";
import { useResource } from "@/lib/api/use-resource";
import { ErrorCard, InlineError, LoadingCard } from "@/components/ui/states";

export default function EditAssessmentQuestionsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const qs = useResource(() => adminApi.questions(id) as Promise<
    { id: string; prompt: string; options: { key: string; label: string }[]; correct_option_key: string; marks: number }[]
  >, [id]);

  const [prompt, setPrompt] = useState("");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [c, setC] = useState("");
  const [d, setD] = useState("");
  const [correct, setCorrect] = useState("A");
  const [marks, setMarks] = useState("25");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const options = [
        { key: "A", label: a },
        { key: "B", label: b },
        { key: "C", label: c },
        { key: "D", label: d },
      ].filter((o) => o.label.trim());
      await adminApi.addQuestion(id, {
        prompt,
        options,
        correct_option_key: correct,
        marks: Number(marks),
        sort_order: (qs.data?.length ?? 0) + 1,
      });
      setPrompt("");
      setA("");
      setB("");
      setC("");
      setD("");
      qs.reload();
    } catch {
      setErr("Could not add question. Check marks total toward 100.");
    } finally {
      setBusy(false);
    }
  }

  const total = (qs.data ?? []).reduce((s, q) => s + Number(q.marks), 0);

  return (
    <>
      <PageHeader
        eyebrow="Admin Dashboard"
        title="Edit questions"
        description={`Marks so far: ${total} / 100`}
        action={
          <Link href="/admin/assessments" className="text-sm font-semibold text-violet hover:underline">
            Back to assessments
          </Link>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card>
          <CardTitle>Questions</CardTitle>
          {qs.loading && !qs.data ? (
            <LoadingCard rows={3} />
          ) : qs.error ? (
            <ErrorCard error={qs.error} onRetry={qs.reload} />
          ) : (
            <ul className="space-y-4 text-sm">
              {(qs.data ?? []).map((q, i) => (
                <li key={q.id} className="rounded-btn border border-line px-4 py-3">
                  <p className="font-semibold text-navy">
                    {i + 1}. {q.prompt}{" "}
                    <span className="text-xs font-normal text-muted">({q.marks} marks)</span>
                  </p>
                  <p className="mt-1 text-muted">Correct: {q.correct_option_key}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardTitle>Add question</CardTitle>
          <form onSubmit={add} className="space-y-3 text-sm">
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Prompt"
              className="min-h-20 w-full rounded-btn border border-line px-3 py-2"
              required
            />
            {(["A", "B", "C", "D"] as const).map((key, i) => (
              <input
                key={key}
                value={[a, b, c, d][i]}
                onChange={(e) => [setA, setB, setC, setD][i](e.target.value)}
                placeholder={`Option ${key}`}
                className="w-full rounded-btn border border-line px-3 py-2"
                required={i < 2}
              />
            ))}
            <div className="flex gap-3">
              <label className="flex-1">
                Correct
                <select
                  value={correct}
                  onChange={(e) => setCorrect(e.target.value)}
                  className="mt-1 w-full rounded-btn border border-line px-3 py-2"
                >
                  {["A", "B", "C", "D"].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label className="w-24">
                Marks
                <input
                  value={marks}
                  onChange={(e) => setMarks(e.target.value)}
                  className="mt-1 w-full rounded-btn border border-line px-3 py-2"
                />
              </label>
            </div>
            <InlineError message={err} />
            <Button type="submit" disabled={busy}>
              {busy ? "Adding…" : "Add question"}
            </Button>
          </form>
        </Card>
      </div>
    </>
  );
}
