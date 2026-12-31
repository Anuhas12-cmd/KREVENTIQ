import {
  Activity,
  CheckCircle2,
  Clock3,
  Gauge,
  RefreshCw,
  ShieldCheck,
  Target,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { api, type Evaluation, type Metrics } from "./lib/api";
function percent(value: number) {
  return Math.round(value * 100) + "%";
}
export function Insights({ close }: { close: () => void }) {
  const [metrics, setMetrics] = useState<Metrics>();
  const [evaluation, setEvaluation] = useState<Evaluation>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function refresh() {
    setBusy(true);
    setError("");
    try {
      const [m, e] = await Promise.all([api.metrics(), api.evaluate()]);
      setMetrics(m);
      setEvaluation(e);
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
        <span>Useful {metrics?.feedback?.useful ?? 0}</span>
        <span>Needs review {metrics?.feedback?.review ?? 0}</span>
      </div>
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
