import { useEffect, useRef, useState } from "react";
import { Download, Play } from "lucide-react";
import { api, type ToolBenchmark } from "./lib/api";
import { tools } from "./Intelligence";

function download(report: ToolBenchmark) {
  const file = new Blob([JSON.stringify(report, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = "kreventiq-tool-checks.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ToolChecks() {
  const [report, setReport] = useState<ToolBenchmark>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const task = useRef<AbortController | null>(null);
  useEffect(() => () => task.current?.abort(), []);
  async function run() {
    const controller = new AbortController();
    task.current = controller;
    setBusy(true);
    setReport(undefined);
    setError("");
    try {
      setReport(await api.evaluateTools(controller.signal));
    } catch (err) {
      if (!controller.signal.aborted)
        setError(
          err instanceof Error ? err.message : "Could not run tool checks.",
        );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="benchmark tool-checks"
      aria-label="Intelligence benchmark"
    >
      <div className="section-title">
        <div>
          <h2>Intelligence benchmark</h2>
          <p>
            Check decisions and citations against the sample library and two
            isolated policy revisions.
          </p>
        </div>
      </div>
      <div className="test-actions">
        <button className="pill" disabled={busy} onClick={run}>
          <Play />
          {busy ? "Checking tools…" : "Run tool checks"}
        </button>
        {report && (
          <button className="pill" onClick={() => download(report)}>
            <Download />
            Download results
          </button>
        )}
        <small aria-live="polite">
          {report &&
            report.passed +
              " of " +
              report.total +
              " passed · " +
              (report.total - report.passed - report.errors) +
              " missed · " +
              report.errors +
              " errors"}
        </small>
      </div>
      {error && <p role="alert">{error}</p>}
      {(["verity", "chronos", "neuron"] as const).map((mode) => {
        const { icon: Icon, name, description } = tools[mode];
        const rows = report?.results.filter((r) => r.mode === mode);
        return (
          <div className="tool-check-group" key={mode}>
            <h3>
              <Icon />
              {name}{" "}
              <small>
                {rows
                  ? rows.filter((r) => r.status === "pass").length +
                    " of " +
                    rows.length +
                    " passed"
                  : description}
              </small>
            </h3>
            {rows?.map((r, i) => (
              <details key={i}>
                <summary>
                  <b data-outcome={r.status}>{r.status}</b>
                  {r.question}
                  {r.as_of && " · " + r.as_of}
                  {r.version && " · v" + r.version}
                </summary>
                <small>
                  {r.dated ? "Isolated training PDFs" : "Indexed sample PDFs"} ·
                  Expected {r.expected}
                </small>
                {r.detail && <p role="alert">{r.detail}</p>}
                {r.answer && (
                  <>
                    <p>
                      Decision · {r.answer.status} (
                      {r.decision_ok ? "matched" : "mismatch"})
                    </p>
                    <p>{r.answer.summary}</p>
                    <p>Evidence · {r.evidence_ok ? "matched" : "mismatch"}</p>
                    {!r.evidence_ok && (
                      <div>
                        Expected{" "}
                        {r.expected_items
                          .map(
                            (e) =>
                              e.value +
                              " — " +
                              e.source +
                              " p. " +
                              e.page +
                              " #" +
                              e.number +
                              (e.selected ? " (selected)" : ""),
                          )
                          .join(", ") || "no evidence"}
                      </div>
                    )}
                    {r.answer.items.map((item, j) => (
                      <details className="tool-quote" key={j}>
                        <summary>
                          {item.selected ? "Selected · " : ""}
                          {item.value} · {item.passage.source} p.{" "}
                          {item.passage.page} #{item.passage.number}
                        </summary>
                        <blockquote>{item.passage.text}</blockquote>
                      </details>
                    ))}
                  </>
                )}
              </details>
            ))}
          </div>
        );
      })}
    </section>
  );
}
