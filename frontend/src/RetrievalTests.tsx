import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { FlaskConical, Plus, Play, Square, X } from "lucide-react";
import { api, type Passage } from "./lib/api";
import { RetrievalBaseline } from "./RetrievalBaseline";

import {
  evaluate,
  parseSuite,
  serializeSuite,
  summarize,
  testKey,
  type Result,
  type Expectation,
} from "./lib/retrievalSuite";
type Case = Expectation & {
  id: string;
  result?: Result;
  previous?: Result;
};
export type TestEditor = { add: (question: string) => void };
const storage = "kreventiq.retrieval-tests.v1";

function load(): Case[] {
  try {
    const value = JSON.parse(localStorage.getItem(storage) ?? "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function label(result: Result) {
  return result.status + (result.rank ? " · Rank " + result.rank : "");
}

export const RetrievalTests = forwardRef<
  TestEditor,
  { inspect: (p: Passage) => void }
>(function RetrievalTests({ inspect }, ref) {
  const [tests, setTests] = useState(load);
  const [evidence, setEvidence] = useState<Record<string, Passage[]>>({});
  const [progress, setProgress] = useState("");
  const task = useRef<AbortController | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<Case>();
  const [sources, setSources] = useState<string[]>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [warning, setWarning] = useState("");
  const [removing, setRemoving] = useState("");
  const [duplicate, setDuplicate] = useState(false);
  const [imported, setImported] = useState<Expectation[]>([]);
  const [message, setMessage] = useState("");
  const [fileError, setFileError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const reading = useRef(0);
  const keys = new Set(tests.map(testKey));
  const additions = imported.filter((t) => !keys.has(testKey(t)));
  async function readSuite(input: File) {
    const request = ++reading.current;
    setMessage("");
    setFileError("");
    setImported([]);
    try {
      const parsed = parseSuite(await input.text());
      if (request !== reading.current) return;
      setImported(parsed);
    } catch (err) {
      if (request === reading.current)
        setFileError(
          err instanceof Error ? err.message : "Could not read tests.",
        );
    }
  }
  function merge() {
    persist([
      ...tests,
      ...additions.map((t) => ({ ...t, id: crypto.randomUUID() })),
    ]);
    setMessage(
      "Added " + additions.length + " tests. Existing scores were preserved.",
    );
    setImported([]);
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([serializeSuite(tests)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "kreventiq-tests.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const running = !!progress;
  useEffect(() => () => task.current?.abort(), []);
  const editingId = editing?.id;
  useEffect(() => {
    if (!editingId) return;
    let current = true;
    dialog.current?.showModal();
    dialog.current?.querySelector("textarea")?.focus();
    api
      .list()
      .then((docs) => {
        if (current) setSources(docs.map((d) => d.source));
      })
      .catch(() => {
        if (current) setLoadFailed(true);
      });
    return () => {
      current = false;
    };
  }, [editingId]);
  function persist(next: Case[]) {
    setTests(next);
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      setWarning("");
    } catch {
      setWarning("Browser storage unavailable. Changes may be lost on reload.");
    }
  }
  function edit(test: Case) {
    setEditing(test);
    setSources(undefined);
    setLoadFailed(false);
    setDuplicate(false);
  }
  function add(question: string) {
    edit({ id: crypto.randomUUID(), question, source: "" });
  }
  useImperativeHandle(ref, () => ({ add }));

  function save() {
    if (
      !editing ||
      running ||
      editing.source === "" ||
      !editing.question.trim()
    )
      return;
    const item = {
      id: editing.id,
      question: editing.question.trim(),
      source: editing.source,
      page: editing.page,
    };
    const same = (t: Case) => testKey(t) === testKey(item);
    if (tests.some((t) => t.id !== item.id && same(t))) {
      setDuplicate(true);
      return;
    }
    if (!tests.some(same)) {
      persist(
        tests.some((t) => t.id === item.id)
          ? tests.map((t) => (t.id === item.id ? item : t))
          : [...tests, item],
      );
      setEvidence((old) => ({ ...old, [item.id]: [] }));
    }
    dialog.current?.close();
  }

  async function run() {
    const runId = crypto.randomUUID();
    const controller = new AbortController();
    task.current = controller;
    setRemoving("");
    let next = tests.slice();
    try {
      for (const [i, test] of tests.entries()) {
        setProgress("Testing " + (i + 1) + " of " + tests.length);
        let result: Result;
        let rows: Passage[] = [];
        try {
          // Never give the retriever the expected document as a filter.
          const response = await api.ask(
            test.question,
            "search",
            controller.signal,
            () => {},
          );
          if (!response.results)
            throw new Error("Search returned no result list.");
          result = evaluate(test, response.results);
          rows = response.results.slice(0, 3);
        } catch (error) {
          result = {
            status: "Error",
            message: error instanceof Error ? error.message : "Search failed.",
            time: new Date().toISOString(),
          };
        }
        if (controller.signal.aborted) return;
        result = { ...result, runId, runSize: tests.length };
        next = next.map((t) =>
          t.id === test.id ? { ...t, previous: t.result, result } : t,
        );
        persist(next);
        setEvidence((old) => ({ ...old, [test.id]: rows }));
      }
    } finally {
      task.current = null;
      setProgress("");
    }
  }
  const stats = summarize(tests);
  const percent = (value: number | null) =>
    value === null ? "—" : Math.round(value * 100) + "%";
  return (
    <section
      className="benchmark retrieval-tests"
      aria-label="Custom retrieval tests"
    >
      <div className="section-title">
        <div>
          <h2>Custom retrieval tests</h2>
          <p>
            Check the top three passages across all documents. Tests are saved
            in this browser.
          </p>
        </div>
        <FlaskConical />
      </div>
      <div className="test-actions">
        <button className="pill" disabled={running} onClick={() => add("")}>
          <Plus />
          Add test
        </button>
        {running ? (
          <button className="pill" onClick={() => task.current?.abort()}>
            <Square />
            Stop tests
          </button>
        ) : (
          <button className="pill" disabled={!tests.length} onClick={run}>
            <Play />
            Run tests
          </button>
        )}
        <input
          ref={file}
          hidden
          type="file"
          accept=".json,application/json"
          aria-label="Test suite file"
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            e.target.value = "";
            if (chosen) void readSuite(chosen);
          }}
        />
        <button
          className="pill"
          disabled={running}
          onClick={() => file.current?.click()}
        >
          Import tests
        </button>
        <button
          className="pill"
          disabled={!tests.length || running}
          onClick={download}
        >
          Export tests
        </button>
        <small aria-live="polite">
          {progress ||
            (tests.length
              ? "Latest results · " +
                stats.passed +
                " passed · " +
                stats.missed +
                " missed · " +
                stats.errors +
                " errors · " +
                stats.untested +
                " untested"
              : "Start with a question or use Create test in the review queue.")}
        </small>
      </div>
      {!!imported.length && (
        <div className="suite-preview">
          <strong>
            {additions.length} new · {imported.length - additions.length}{" "}
            already saved
          </strong>
          <small>
            Only questions and expectations will be added. Run tests separately.
          </small>
          {additions.slice(0, 3).map((t) => (
            <div key={testKey(t)}>
              {t.question} → {t.source ?? "No passages"}
              {t.page ? " · p. " + t.page : ""}
            </div>
          ))}
          {additions.length > 3 && (
            <small>And {additions.length - 3} more</small>
          )}
          <div className="test-actions">
            <button
              className="pill"
              disabled={running || !additions.length}
              onClick={merge}
            >
              Add to suite
            </button>
            <button onClick={() => setImported([])}>Cancel import</button>
          </div>
        </div>
      )}
      {message && <small aria-live="polite">{message}</small>}
      {fileError && <p role="alert">{fileError}</p>}
      {stats.passed + stats.missed > 0 && (
        <div className="suite-stats">
          <span>
            Hit rate @3 <strong>{percent(stats.hitAt3)}</strong>
          </span>
          <span>
            MRR @3 <strong>{stats.mrrAt3?.toFixed(3) ?? "—"}</strong>
          </span>
          <span>
            No-result accuracy{" "}
            <strong>{percent(stats.noResultAccuracy)}</strong>
          </span>
          <small>
            Hit rate counts expected sources in the top three. MRR rewards
            higher ranks. Errors and untested cases are excluded.
          </small>
        </div>
      )}
      <RetrievalBaseline tests={tests} running={running} />
      {warning && <p role="alert">{warning}</p>}
      {tests.map((test) => (
        <div className="test-row" key={test.id}>
          <strong>{test.question}</strong>
          <span>
            {test.source
              ? test.source +
                (test.page ? " · Page " + test.page : " · Any page")
              : "Expect no passages"}
          </span>
          <div className="test-actions">
            <b data-result={test.result?.status}>
              {test.result ? label(test.result) : "Untested"}
            </b>
            {test.previous && <small>Previously {label(test.previous)}</small>}
            {test.result && (
              <small>{new Date(test.result.time).toLocaleString()}</small>
            )}
            <button disabled={running} onClick={() => edit(test)}>
              Edit
            </button>
            {removing === test.id ? (
              <>
                <button
                  onClick={() => {
                    persist(tests.filter((t) => t.id !== test.id));
                    setRemoving("");
                  }}
                >
                  Confirm removal
                </button>
                <button onClick={() => setRemoving("")}>Cancel</button>
              </>
            ) : (
              <button disabled={running} onClick={() => setRemoving(test.id)}>
                Remove
              </button>
            )}
          </div>
          {test.result?.message && <small>{test.result.message}</small>}
          {test.result &&
            test.result.status !== "Error" &&
            evidence[test.id] && (
              <div className="test-actions">
                {evidence[test.id].length === 0 && (
                  <small>No passages returned</small>
                )}
                {evidence[test.id].map((p, i) => (
                  <button className="pill" key={i} onClick={() => inspect(p)}>
                    #{i + 1} {p.source} · p. {p.page}
                  </button>
                ))}
              </div>
            )}
        </div>
      ))}
      <dialog
        className="test-editor"
        ref={dialog}
        aria-label="Retrieval test"
        onClose={() => setEditing(undefined)}
      >
        {editing && (
          <form
            onChange={() => setDuplicate(false)}
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <header className="flex justify-between items-center">
              <h2>Retrieval test</h2>
              <button
                type="button"
                aria-label="Close test editor"
                onClick={() => dialog.current?.close()}
              >
                <X />
              </button>
            </header>
            <label>
              Test question
              <textarea
                required
                maxLength={1500}
                value={editing.question}
                onChange={(e) =>
                  setEditing({ ...editing, question: e.target.value })
                }
              />
            </label>
            <label>
              Expected result
              <select
                value={editing.source ?? ":none"}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    source:
                      e.target.value === ":none" ? undefined : e.target.value,
                    page: undefined,
                  })
                }
              >
                <option value="" disabled>
                  Choose a document or no passages
                </option>
                <option value=":none">No passages</option>
                {editing.source && !sources?.includes(editing.source) && (
                  <option value={editing.source}>
                    {editing.source} (unavailable)
                  </option>
                )}
                {sources?.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
            {editing.source && (
              <label>
                Expected page (optional)
                <input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="Any page"
                  value={editing.page ?? ""}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      page: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                />
              </label>
            )}
            {loadFailed && (
              <p role="alert">
                Could not load documents. Reopen the editor to retry.
              </p>
            )}
            {duplicate && (
              <p role="alert">
                This question and expected result are already saved.
              </p>
            )}
            <small>
              Changing a test clears its previous scores. Running tests records
              searches in local telemetry.
            </small>
            {running && (
              <small>Wait for the active run to finish before saving.</small>
            )}
            <button
              className="pill"
              disabled={
                running ||
                !editing.question.trim() ||
                editing.source === "" ||
                (!!editing.source && !sources?.includes(editing.source))
              }
            >
              Save test
            </button>
          </form>
        )}
      </dialog>
    </section>
  );
});
