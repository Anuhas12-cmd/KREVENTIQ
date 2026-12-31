import { useEffect, useRef, useState } from "react";
import { Download, FileText, RefreshCw, X } from "lucide-react";
import { api, type Answer, type Passage } from "./lib/api";
import { createDraft } from "./lib/draft";

type Saved = { question: string; answer: Answer; sources?: string[] };

function key(p: Passage) {
  return JSON.stringify([p.source, p.page, p.number, p.text]);
}

function citationLabel(p: Passage, other: Answer, original: boolean) {
  if (other.citations.some((item) => key(item) === key(p))) return "Retained";
  return original ? "No longer cited" : "New";
}

function difference(before: Answer, after: Answer) {
  const previous = new Set(before.citations.map(key));
  const current = new Set(after.citations.map(key));
  const shared = [...previous].filter((k) => current.has(k)).length;
  return [
    before.answer === after.answer
      ? "Answer text unchanged"
      : "Answer text changed",
    current.size -
      shared +
      (current.size - shared === 1 ? " new citation" : " new citations"),
    previous.size - shared + " no longer cited",
    shared + " retained",
  ].join(" · ");
}

function exportComparison(
  saved: Saved,
  question: string,
  current: Answer,
  time: string,
) {
  const lines = [
    "# KREVENTIQ answer comparison",
    "",
    "Run time: " + time,
    "",
    "Original question: " + saved.question,
    "",
    "Standalone question: " + question,
    "",
    "Document scope: " + (saved.sources?.join(", ") || "All indexed documents"),
    "",
    difference(saved.answer, current),
    "",
  ];
  for (const [title, answer] of [
    ["Saved answer", saved.answer],
    ["Current answer", current],
  ] as const) {
    lines.push("## " + title, "", answer.answer, "");
    if (!answer.citations.length) lines.push("No citations.", "");
    for (const c of answer.citations)
      lines.push(
        "- [" +
          c.id +
          "] " +
          c.source +
          ", page " +
          c.page +
          ", passage " +
          c.number +
          " · " +
          citationLabel(
            c,
            answer === current ? saved.answer : current,
            answer !== current,
          ),
      );
    lines.push("");
  }
  const url = URL.createObjectURL(
    new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "kreventiq-comparison.md";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AnswerComparison({
  saved,
  inspect,
  close,
}: {
  saved: Saved;
  inspect: (p: Passage) => void;
  close: () => void;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const task = useRef<AbortController | null>(null);
  const [running, setRunning] = useState(false);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ answer: Answer; time: string }>();
  const question = saved.answer.resolved_question || saved.question;

  useEffect(() => {
    panel.current?.showModal();
    return () => task.current?.abort();
  }, []);

  async function run() {
    const controller = new AbortController();
    task.current = controller;
    setRunning(true);
    setError("");
    setPreview("");
    const draft = createDraft();
    const unsubscribe = draft.subscribe(() =>
      setPreview(draft.snapshot().join("")),
    );
    try {
      const turn = await api.ask(
        question,
        "chat",
        controller.signal,
        draft.append,
        undefined,
        undefined,
        saved.sources,
      );
      if (!turn.answer) throw new Error("No final answer received.");
      if (!controller.signal.aborted)
        setResult({ answer: turn.answer, time: new Date().toISOString() });
    } catch (err) {
      if (!controller.signal.aborted)
        setError(
          err instanceof Error ? err.message : "Could not rerun the question.",
        );
    } finally {
      unsubscribe();
      draft.dispose();
      if (task.current === controller) {
        task.current = null;
        setRunning(false);
        setPreview("");
      }
    }
  }
  function card(title: string, answer: Answer) {
    const original = answer === saved.answer;
    const other = original ? result?.answer : saved.answer;
    return (
      <div className="answer-card">
        <h3>{title}</h3>
        {answer.status === "insufficient_evidence" && (
          <small>Insufficient evidence</small>
        )}
        <p>{answer.answer}</p>
        {!answer.citations.length && <small>No citations</small>}
        {answer.citations.map((c) => (
          <button key={c.id} className="pill" onClick={() => inspect(c)}>
            <FileText />[{c.id}] {c.source} · p. {c.page}
            {!running && other && " · " + citationLabel(c, other, original)}
          </button>
        ))}
      </div>
    );
  }
  return (
    <dialog
      className="answer-comparison"
      aria-labelledby="comparison-title"
      ref={panel}
      onCancel={close}
    >
      <section>
        <header className="flex justify-between items-center">
          <h2 id="comparison-title">Compare answers</h2>
          <button aria-label="Close comparison" onClick={close}>
            <X />
          </button>
        </header>
        <h3>{saved.question}</h3>
        {question !== saved.question && <p>Standalone question · {question}</p>}
        <small>
          Document scope ·{" "}
          {saved.sources?.join(", ") || "All indexed documents"}
        </small>
        <p>
          Run a fresh search without prior messages or pinned passages. Your
          saved answer and rating stay unchanged.
        </p>
        <div className="flex flex-wrap gap-2">
          {running ? (
            <button className="pill" onClick={() => task.current?.abort()}>
              Stop comparison
            </button>
          ) : (
            <button className="pill" onClick={run}>
              <RefreshCw />
              {result ? "Run again" : "Run comparison"}
            </button>
          )}
          {result && !running && (
            <button
              className="pill"
              onClick={() =>
                exportComparison(saved, question, result.answer, result.time)
              }
            >
              <Download />
              Export comparison
            </button>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        {result && !running && (
          <small className="comparison-summary" aria-live="polite">
            {difference(saved.answer, result.answer)} ·{" "}
            {new Date(result.time).toLocaleString()}
          </small>
        )}
        <div className="answer-pair">
          {card("Saved answer", saved.answer)}
          {result && !running ? (
            card("Current answer", result.answer)
          ) : (
            <div className="answer-card">
              <h3>Current answer</h3>
              <p>
                {running
                  ? preview || "Searching the current library…"
                  : "Run the question to compare answers and citations."}
              </p>
            </div>
          )}
        </div>
      </section>
    </dialog>
  );
}
