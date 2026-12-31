import { useState } from "react";
import { GitCompareArrows } from "lucide-react";
import {
  compareRuns,
  completedRun,
  readBaseline,
  sameSuite,
  summarize,
  type Expectation,
  type Result,
  type Scored,
} from "./lib/retrievalSuite";

const storage = "kreventiq.retrieval-baseline.v1";
function load() {
  const data = localStorage.getItem(storage);
  return data ? readBaseline(data) : null;
}
function outcome(r: Result) {
  return r.rank ? "Rank " + r.rank : r.status;
}
function metric(value: number | null, rank = false) {
  return value === null
    ? "—"
    : rank
      ? value.toFixed(3)
      : Math.round(value * 100) + "%";
}

export function RetrievalBaseline({
  tests,
  running,
}: {
  tests: (Expectation & { result?: Result })[];
  running: boolean;
}) {
  const [baseline, setBaseline] = useState<Scored[] | null>(() => {
    try {
      return load();
    } catch {
      return null;
    }
  });
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<"replace" | "clear">();
  const current = !running && completedRun(tests) ? tests : null;
  const compatible = baseline && sameSuite(tests, baseline);
  const comparison =
    current && baseline && compatible ? compareRuns(current, baseline) : null;
  const stats = summarize(tests);
  function update(rows: Scored[] | null) {
    try {
      if (rows) {
        const data = JSON.stringify({
          results: rows.map(({ question, source, page, result }) => ({
            question,
            source,
            page,
            result,
          })),
        });
        const snapshot = readBaseline(data);
        localStorage.setItem(storage, data);
        setBaseline(snapshot);
      } else {
        localStorage.removeItem(storage);
        setBaseline(null);
      }
      setError("");
      setConfirm(undefined);
    } catch {
      setError("Could not update the baseline. Check browser storage.");
    }
  }
  if (!tests.length && !baseline) return null;
  return (
    <div className="run-baseline">
      <div className="test-actions">
        <GitCompareArrows />
        <strong>Retrieval baseline</strong>
        {baseline && (
          <small>
            {baseline.length} tests ·{" "}
            {new Date(
              baseline[baseline.length - 1].result.time,
            ).toLocaleString()}
          </small>
        )}
      </div>
      {!baseline && (
        <small>
          Save one complete run here to track changes in rank and missed
          evidence.
        </small>
      )}
      {baseline && !compatible && (
        <small>
          Questions or expected results changed. Restore the original tests or
          replace the baseline after a full run.
        </small>
      )}
      {!current && !running && tests.length > 0 && (
        <small>
          Run all tests without errors to enable comparison. Misses are allowed.
        </small>
      )}
      {comparison && (
        <div aria-live="polite">
          <div className="baseline-counts">
            <span data-change="Improved">{comparison.improved} improved</span>
            <span data-change="Regressed">
              {comparison.regressed} regressed
            </span>
            <span>{comparison.unchanged} unchanged</span>
          </div>
          <small>Baseline → latest run</small>
          <div className="baseline-metrics">
            <span>
              Hit rate @3{" "}
              <b>
                {metric(comparison.baseline.hitAt3)} → {metric(stats.hitAt3)}
              </b>
            </span>
            <span>
              MRR @3{" "}
              <b>
                {metric(comparison.baseline.mrrAt3, true)} →{" "}
                {metric(stats.mrrAt3, true)}
              </b>
            </span>
            <span>
              No-result accuracy{" "}
              <b>
                {metric(comparison.baseline.noResultAccuracy)} →{" "}
                {metric(stats.noResultAccuracy)}
              </b>
            </span>
          </div>
          {comparison.changes
            .filter((c) => c.change !== "Unchanged")
            .map((c, i) => (
              <div key={i} className="baseline-change">
                <span data-change={c.change}>
                  {c.change} · {outcome(c.before)} → {outcome(c.after)}
                </span>
                <div>{c.question}</div>
                <small>
                  {c.source ?? "No passages"}
                  {c.page ? " · p. " + c.page : ""}
                </small>
              </div>
            ))}
        </div>
      )}
      <div className="test-actions">
        {confirm ? (
          <>
            <button
              className="pill"
              disabled={running || (confirm === "replace" && !current)}
              onClick={() => update(confirm === "clear" ? null : current)}
            >
              {confirm === "clear" ? "Confirm clear" : "Confirm replacement"}
            </button>
            <button onClick={() => setConfirm(undefined)}>Cancel</button>
          </>
        ) : (
          <>
            <button
              className="pill"
              disabled={!current}
              onClick={() =>
                baseline ? setConfirm("replace") : update(current)
              }
            >
              {baseline ? "Replace baseline" : "Save baseline"}
            </button>
            {baseline && (
              <button disabled={running} onClick={() => setConfirm("clear")}>
                Clear baseline
              </button>
            )}
          </>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
