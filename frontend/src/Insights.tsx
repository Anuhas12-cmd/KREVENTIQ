import {
  Activity,
  ArrowUpRight,
  ClipboardCheck,
  CheckCircle2,
  Clock3,
  Gauge,
  RefreshCw,
  ShieldCheck,
  Target,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  api,
  type Evaluation,
  type Metrics,
  type Thread,
  type Rating,
} from "./lib/api";
function percent(value: number) {
  return Math.round(value * 100) + "%";
}
type QueueProps = {
  threads: Thread[];
  feedback: Record<string, Rating>;
  openAnswer: (id: string, index: number) => void;
  toggleReview: (id: string, index: number) => void;
};

export function Insights({
  loadFeedback,
  ...queue
}: QueueProps & { loadFeedback: () => Promise<void> }) {
  const [metrics, setMetrics] = useState<Metrics>();
  const [evaluation, setEvaluation] = useState<Evaluation>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function refresh() {
    setBusy(true);
    setError("");
    try {
      await Promise.all([
        api.metrics().then(setMetrics),
        api.evaluate().then(setEvaluation),
        loadFeedback(),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load insights.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <section className="insights wrap">
      <header className="insights-head">
        <div>
          <small className="eyebrow">KREVENTIQ / LOCAL OBSERVABILITY</small>
          <h1>Retrieval insights</h1>
          <p>Measure evidence quality on this machine.</p>
        </div>
        <button className="pill" onClick={() => void refresh()} disabled={busy}>
          <RefreshCw className={busy ? "spin" : ""} />
          Refresh
        </button>
      </header>
      {error && <p role="alert">{error}</p>}
      <div className="metric-grid">
        <Metric
          icon={Activity}
          label="Requests"
          value={metrics?.requests ?? "—"}
          note="Recorded locally"
        />
        <Metric
          icon={ShieldCheck}
          label="Evidence rate"
          value={metrics ? percent(metrics.evidence_rate) : "—"}
          note="Answers with cited evidence"
        />
        <Metric
          icon={Clock3}
          label="P95 latency"
          value={metrics ? metrics.p95_latency_ms + " ms" : "—"}
          note="Completed requests"
        />
        <Metric
          icon={Target}
          label="Benchmark"
          value={evaluation ? evaluation.passed + "/" + evaluation.total : "—"}
          note={
            evaluation
              ? percent(evaluation.accuracy) + " passed"
              : "Bundled questions"
          }
        />
      </div>
      <div className="feedback-summary">
        <strong>Answer feedback</strong>
        <span>Useful {metrics?.feedback?.useful ?? "—"}</span>
        <span>Needs review {metrics?.feedback?.review ?? "—"}</span>
      </div>
      <ReviewQueue {...queue} />
      <section className="benchmark">
        <div className="section-title">
          <div>
            <h2>Quality benchmark</h2>
            <p>Five fixed questions against the sample PDFs.</p>
          </div>
          <Gauge />
        </div>
        {evaluation?.results.map((row) => (
          <div className="benchmark-row" key={row.id}>
            <span className={row.status === "pass" ? "pass" : "fail"}>
              {row.status === "pass" ? <CheckCircle2 /> : <XCircle />}
            </span>
            <span className="truncate">{row.question}</span>
            <small>{row.latency_ms} ms</small>
          </div>
        ))}
      </section>
      <small className="insights-foot">
        Telemetry stays in the local API data directory. It contains questions,
        modes, result statuses and timings.
      </small>
    </section>
  );
}
function ReviewQueue({
  threads,
  feedback,
  openAnswer,
  toggleReview,
}: QueueProps) {
  const [done, setDone] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(5);
  const items = threads.flatMap(({ id, turns }) =>
    turns
      .flatMap((turn, index) => {
        if (!turn.answer || feedback[id + ":" + index] !== "review") return [];
        return [
          {
            id,
            index,
            question: turn.question,
            answer: turn.answer,
            reviewed: !!turn.reviewed,
          },
        ];
      })
      .reverse(),
  );
  const pending = items.filter((item) => !item.reviewed).length;
  const term = query.trim().toLowerCase();
  const matches = items.filter(
    ({ reviewed, question, answer }) =>
      reviewed === done &&
      (!term ||
        [
          question,
          answer.answer,
          ...answer.citations.map((c) => c.source),
        ].some((value) => value.toLowerCase().includes(term))),
  );
  return (
    <section className="benchmark review-queue" aria-label="Review queue">
      <div className="section-title">
        <div>
          <h2>Review queue</h2>
          <p>
            Flagged answers from chats saved in this browser. Completing a
            review keeps the original rating.
          </p>
        </div>
        <ClipboardCheck />
      </div>
      <div className="review-tools">
        {[false, true].map((completed) => (
          <button
            key={String(completed)}
            className="pill"
            aria-pressed={completed === done}
            onClick={() => {
              setDone(completed);
              setLimit(5);
            }}
          >
            {completed
              ? "Reviewed " + (items.length - pending)
              : "Pending " + pending}
          </button>
        ))}
        <input
          type="search"
          aria-label="Search flagged answers"
          placeholder="Search questions, answers or PDFs"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setLimit(5);
          }}
        />
      </div>
      {!matches.length && (
        <small>
          {term
            ? "No matching answers."
            : done
              ? "No completed reviews yet."
              : "No pending reviews in saved chats."}
        </small>
      )}
      {matches.slice(0, limit).map(({ id, index, question, answer }) => (
        <div className="review-item" key={id + ":" + index}>
          <button className="review-link" onClick={() => openAnswer(id, index)}>
            <small>
              Turn {index + 1} ·{" "}
              {answer.citations.length
                ? [...new Set(answer.citations.map((c) => c.source))].join(", ")
                : "No citations"}
            </small>
            <strong>
              {question} <ArrowUpRight />
            </strong>
            <span>{answer.answer}</span>
          </button>
          <button className="pill" onClick={() => toggleReview(id, index)}>
            {done ? "Reopen" : "Mark reviewed"}
          </button>
        </div>
      ))}
      {limit < matches.length && (
        <button className="pill" onClick={() => setLimit(limit + 5)}>
          Show more
        </button>
      )}
    </section>
  );
}
function Metric({
  icon: Icon,
  label,
  value,
  note,
}: {
  icon: typeof Activity;
  label: string;
  value: string | number;
  note: string;
}) {
  return (
    <div className="metric-card">
      <Icon />
      <small>{label}</small>
      <strong>{value}</strong>
      <span>{note}</span>
    </div>
  );
}
