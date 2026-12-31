import { Sparkles } from "lucide-react";
import { routeQuestion } from "./lib/router";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUp,
  Square,
  BookOpen,
  Clock3,
  FileText,
  Library,
  MessageSquare,
  PanelLeft,
  Plus,
  Search,
  SquarePen,
  Trash2,
  Upload,
  X,
  Layers,
  LoaderCircle,
  Paperclip,
  Link2,
  Unlink,
  Pin,
  Activity,
  Download,
  ChartNoAxesCombined,
} from "lucide-react";
import {
  api,
  hosted,
  findings,
  type Rating,
  type Turn,
  type Doc,
  type Thread,
  type Mode,
  type Passage,
  type ChatContext,
} from "@/lib/api";
import { Evidence, ResponseView } from "./Evidence";
import "@fontsource-variable/inter";
import "./index.css";

import { createDraft, type Draft } from "./lib/draft";
import Aurora from "./Aurora";
import { SourcePicker } from "./SourcePicker";
import { ToolPicker, toolFor } from "./Intelligence";
import { Insights } from "./Insights";
const Message = memo(ResponseView);
const storageKey = "kreventiq.history.v1";
function history() {
  try {
    return JSON.parse(localStorage.getItem(storageKey) ?? "[]") as Thread[];
  } catch {
    return [];
  }
}
function useMedia(query: string) {
  const [matches, set] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const change = () => set(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, [query]);
  return matches;
}

function previousChat(turns: Turn[]) {
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i];
    if (t.mode !== "chat") break;
    if (t.answer?.citations.length) return t;
  }
}
function markdownReport(thread: Thread) {
  const lines = [
    "# KREVENTIQ research report",
    "",
    "Generated: " + new Date().toISOString(),
    "",
  ];

  for (const [index, turn] of thread.turns.entries()) {
    lines.push("## " + (index + 1) + ". " + turn.question, "");
    lines.push(
      "Source scope: " + (turn.sources?.join(", ") || "All indexed documents"),
      "",
    );
    if (turn.answer) {
      lines.push(turn.answer.answer, "");
      if (turn.answer.citations.length) {
        lines.push("### Sources", "");
        for (const citation of turn.answer.citations)
          lines.push(
            "- [" +
              citation.id +
              "] " +
              citation.source +
              ", page " +
              citation.page +
              ", passage " +
              citation.number,
          );
        lines.push("");
      }
    } else if (turn.analysis || turn.combined) {
      for (const { mode, analysis } of findings(turn)) {
        lines.push("### " + toolFor(mode)?.name, "");
        if (mode === "chronos" && turn.filters?.as_of)
          lines.push(
            "As of " +
              turn.filters.as_of +
              (turn.filters.version != null
                ? " / v" + turn.filters.version
                : ""),
            "",
          );
        lines.push(
          "**" + analysis.status + "** - " + analysis.summary,
          "",
          "### Evidence",
          "",
        );
        for (const item of analysis.items)
          lines.push(
            "- " +
              item.label +
              ": " +
              item.value +
              " - " +
              item.passage.source +
              ", page " +
              item.passage.page,
          );
        lines.push("");
      }
    } else if (turn.results) {
      lines.push("### Ranked passages", "");
      for (const passage of turn.results)
        lines.push(
          "- " +
            passage.source +
            ", page " +
            passage.page +
            ": " +
            passage.text,
        );
      lines.push("");
    }
  }
  return lines.join(String.fromCharCode(10));
}
function App() {
  const mobile = useMedia("(max-width: 760px)");
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const [sidebar, expand] = useState(!mobile);
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [threads, save] = useState(history);
  const [active, select] = useState("");
  const [library, showLibrary] = useState(false);
  const [insights, showInsights] = useState(false);
  const [chunks, setChunks] = useState<Passage[]>([]);
  const [source, inspect] = useState<Passage>();
  const [pinned, pin] = useState<Passage>();
  const [sources, setSources] = useState<string[]>();
  const [selection, selectMode] = useState<Mode | "auto">("auto");
  const [route, setRoute] = useState(() => routeQuestion(""));
  const automatic = selection === "auto";
  const mode = automatic ? route.mode : selection;
  function setMode(next: Mode | "auto") {
    if (next !== "chat") pin(undefined);
    selectMode(next);
    fail("");
  }
  const [asOf, setAsOf] = useState("");
  const [version, setVersion] = useState("");
  const tool = toolFor(automatic ? "chat" : mode);
  const [dateOverride, changeDate] = useState<string>();
  const [versionOverride, changeVersion] = useState<string>();
  const dateValue = automatic ? (dateOverride ?? route.date ?? "") : asOf;
  const versionValue = automatic
    ? (versionOverride ?? route.version ?? "")
    : version;
  const combined = automatic && !!route.extra?.length;
  const reason =
    combined && (mode !== "chronos" || dateValue)
      ? "Check each tool against the same sources."
      : mode === "chronos" && dateValue
        ? "Check the policy on one date."
        : route.reason;
  const [hasDraft, setHasDraft] = useState(false);
  const [pending, setPending] = useState<
    Turn & { draft: Draft; controller: AbortController }
  >();
  const streamed = useRef<Turn | undefined>(undefined);
  const [latest, setLatest] = useState<Turn>();
  const composer = useRef<HTMLDivElement>(null);
  const origin = useRef<number | undefined>(undefined);
  function edit(text: string) {
    if (input.current) input.current.value = text;
    updateDraft(text);
  }
  function updateDraft(text: string) {
    setHasDraft(Boolean(text.trim()));
    const next = routeQuestion(text);
    setRoute((prev) =>
      prev.mode === next.mode &&
      prev.reason === next.reason &&
      prev.extra?.join() === next.extra?.join() &&
      prev.date === next.date &&
      prev.version === next.version
        ? prev
        : next,
    );
    if (error === "Choose an effective date for Chronos.") fail("");
    changeDate(undefined);
    changeVersion(undefined);
  }
  const [busy, setBusy] = useState("");
  const [error, fail] = useState("");
  const [notice, notify] = useState("");
  const upload = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const reviewTarget = useRef<number | null>(null);
  const thread = threads.find((t) => t.id === active);
  const previous =
    thread?.turns.at(-1)?.mode === "chat"
      ? previousChat(thread.turns)
      : undefined;
  const lastChat =
    JSON.stringify(previous?.sources) === JSON.stringify(sources)
      ? previous
      : undefined;
  function chooseSources(names?: string[]) {
    setSources(names);
    if (pinned && names && !names.includes(pinned.source)) pin(undefined);
    if (thread)
      persist(
        threads.map((t) => (t === thread ? { ...t, sources: names } : t)),
      );
    fail("");
  }
  const context: ChatContext | undefined =
    mode !== "chat"
      ? undefined
      : pinned
        ? { kind: "passage", passages: [pinned] }
        : !thread?.independent && lastChat?.answer
          ? {
              kind: "follow_up",
              previous_question: (
                lastChat.answer.resolved_question ?? lastChat.question
              ).slice(0, 1500),
              passages: lastChat.answer.citations,
            }
          : undefined;
  useEffect(() => {
    if (pinned) input.current?.focus();
  }, [pinned]);
  function askAbout(passage: Passage) {
    if (sources && !sources.includes(passage.source)) {
      inspect(undefined);
      fail(
        "Include " +
          passage.source +
          " in your sources before asking about this passage.",
      );
      return;
    }
    inspect(undefined);
    if (library) navigate();
    setMode("chat");
    pin(passage);
    fail("");
  }
  const [feedback, setFeedback] = useState<Record<string, Rating>>({});
  const feedbackVersion = useRef(0);
  const loadSequence = useRef(0);
  const loadFeedback = useCallback(async () => {
    const request = ++loadSequence.current;
    const version = feedbackVersion.current;
    const saved = await api.ratings();
    if (request !== loadSequence.current) return;
    if (version === feedbackVersion.current) setFeedback(saved);
    else setFeedback((current) => ({ ...saved, ...current }));
  }, []);
  useEffect(() => {
    loadFeedback().catch(() => fail("Could not load saved answer ratings."));
  }, [loadFeedback]);
  const rate = useCallback(async (answer_id: string, rating: Rating) => {
    await api.feedback({ answer_id, rating });
    feedbackVersion.current++;
    setFeedback((current) => ({ ...current, [answer_id]: rating }));
  }, []);
  // Reflagging a previously corrected answer starts a new review.
  useEffect(() => {
    if (
      !threads.some((t) =>
        t.turns.some(
          (turn, i) => turn.reviewed && feedback[t.id + ":" + i] === "useful",
        ),
      )
    )
      return;
    persist(
      threads.map((t) => ({
        ...t,
        turns: t.turns.map((turn, i) =>
          turn.reviewed && feedback[t.id + ":" + i] === "useful"
            ? { ...turn, reviewed: false }
            : turn,
        ),
      })),
    );
  }, [feedback, threads]);
  const home = !insights && !library && !thread && !busy;
  const samples =
    docs?.some((d) => d.source === "moonleaf.pdf") &&
    (!sources || sources.includes("moonleaf.pdf"));
  const prompts =
    samples && tool
      ? [[tool.icon, tool.prompt, tool.sample] as const]
      : samples
        ? ([
            [Clock3, "Library hours", "What are the library hours?"],
            [BookOpen, "Borrowing limits", "How many books can I borrow?"],
            [Layers, "Study rooms", "How long can I reserve study rooms?"],
          ] as const)
        : [];

  async function run(label: string, action: () => Promise<void>) {
    if (busy) return;
    setBusy(label);
    fail("");
    notify("");
    try {
      await action();
    } catch (e) {
      fail(
        e instanceof Error ? e.message : "Something went wrong. Please retry.",
      );
    } finally {
      setPending(undefined);
      setBusy("");
    }
  }
  async function refresh() {
    setDocs(await api.list());
  }
  useEffect(() => {
    refresh().catch((e) => fail(e.message));
  }, []);
  useEffect(() => {
    expand(!mobile);
  }, [mobile]);
  // Measure once per send. The browser handles the slide without a JS frame loop.
  useLayoutEffect(() => {
    const box = composer.current;
    const from = origin.current;
    origin.current = undefined;
    if (box && from !== undefined && !reduced) {
      const dy = from - box.getBoundingClientRect().top;
      box.animate(
        [
          { transform: "translateY(" + dy + "px)" },
          { transform: "translateY(0)" },
        ],
        { duration: 360, easing: "cubic-bezier(.2,.8,.2,1)" },
      );
    }
  }, [pending, reduced]);
  useLayoutEffect(() => {
    const list = scroll.current;
    if (!list || library) return;
    if (reviewTarget.current !== null) {
      const target =
        list.querySelectorAll<HTMLElement>("article")[reviewTarget.current];
      reviewTarget.current = null;
      if (target) {
        target.tabIndex = -1;
        target.addEventListener(
          "blur",
          () => target.removeAttribute("tabindex"),
          { once: true },
        );
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "start" });
        return;
      }
    }
    const current = list.querySelector<HTMLElement>("article:last-child");
    // Keep the beginning of a long reply readable instead of jumping to its end.
    if (latest && streamed.current === latest) {
      if (list.scrollHeight - list.clientHeight - list.scrollTop < 130)
        list.scrollTo({
          top: list.scrollHeight,
          behavior: reduced ? "instant" : "smooth",
        });
      return;
    }
    if (current && (pending || latest)) {
      const top =
        current.getBoundingClientRect().top -
        list.getBoundingClientRect().top +
        list.scrollTop;
      list.scrollTo({
        top: Math.max(0, top - 16),
        behavior: reduced ? "instant" : "smooth",
      });
    } else list.scrollTop = list.scrollHeight;
  }, [active, pending, library, latest]);
  function persist(next: Thread[]) {
    save(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      fail(
        "Browser storage unavailable. Changes to history may be lost on reload.",
      );
    }
  }
  function navigate(id = "", files = false) {
    showInsights(false);
    setSources(threads.find((t) => t.id === id)?.sources);
    pin(undefined);
    const last = threads.find((t) => t.id === id)?.turns.at(-1);
    selectMode(!last || last.autoReason ? "auto" : last.mode);
    setAsOf(last?.filters?.as_of ?? "");
    setVersion(last?.filters?.version?.toString() ?? "");
    setLatest(undefined);
    select(id);
    showLibrary(files);
    setChunks([]);
    edit("");
    fail("");
    notify("");
    if (mobile) expand(false);
    if (!files) input.current?.focus();
  }
  function send() {
    const question = input.current?.value.trim() ?? "";
    if (!question || busy) return;
    if (sources?.some((s) => !docs?.some((d) => d.source === s))) {
      fail(
        "A selected document is unavailable. Review sources before sending.",
      );
      return;
    }
    if (mode === "chronos" && !dateValue) {
      fail("Choose an effective date for Chronos.");
      return;
    }
    const filters =
      mode === "chronos"
        ? {
            as_of: dateValue,
            version: versionValue ? Number(versionValue) : undefined,
          }
        : undefined;
    if (home) origin.current = composer.current?.getBoundingClientRect().top;
    setLatest(undefined);
    const controller = new AbortController();
    const draft = createDraft();
    function restoreDraft() {
      edit(question);
      if (automatic && filters) {
        changeDate(dateValue);
        changeVersion(versionValue);
      }
    }
    setPending({ question, mode, controller, draft, filters, sources });
    edit("");
    void run(
      mode === "chat" ? "Checking your documents…" : "Finding passages…",
      async () => {
        let turn: Turn;
        try {
          turn = await api.ask(
            question,
            mode,
            controller.signal,
            draft.append,
            filters,
            context,
            sources,
            automatic ? route.extra : undefined,
          );
          if (controller.signal.aborted) {
            restoreDraft();
            return;
          }
          if (automatic) turn.autoReason = reason;
          if (draft.snapshot().length) streamed.current = turn;
        } catch (error) {
          restoreDraft();
          if (controller.signal.aborted) return;
          throw error;
        } finally {
          draft.dispose();
        }
        setLatest(turn);
        pin(undefined);
        const id = active || crypto.randomUUID();
        persist(
          [
            {
              id,
              turns: [...(thread?.turns ?? []), turn],
              independent: thread?.independent,
              sources,
            },
            ...threads.filter((t) => t.id !== id),
          ].slice(0, 30),
        );
        select(id);
      },
    );
  }
  function add(file: File) {
    if (
      file.size > 10 * 1024 * 1024 ||
      !/\.(pdf|docx|txt|md|markdown)$/i.test(file.name)
    ) {
      fail("Choose a PDF, DOCX, TXT or Markdown file up to 10 MiB.");
      return;
    }
    void run("Indexing document…", async () => {
      const doc = await api.upload(file);
      await refresh();
      notify(
        doc.source +
          (doc.ocr_pages ? " (OCR on " + doc.ocr_pages + " page(s))" : "") +
          (sources
            ? " was uploaded. Select it in sources to use it here."
            : " is ready to search."),
      );
    });
  }
  function remove(doc: Doc) {
    if (
      !confirm(
        "Delete " +
          doc.source +
          " and remove it from search? Saved conversations retain their excerpts.",
      )
    )
      return;
    void run("Removing document…", async () => {
      await api.remove(doc.source);
      setChunks([]);
      await refresh();
    });
  }

  return (
    <div
      className="app dark"
      onKeyDown={(e) => {
        if (e.key === "Escape" && mobile) expand(false);
      }}
    >
      {sidebar && mobile && (
        <button
          className="scrim"
          aria-label="Dismiss navigation"
          onClick={() => expand(false)}
        />
      )}
      {sidebar && (
        <aside>
          <div className="flex items-center justify-between mb-7">
            <strong className="flex items-center gap-2 tracking-widest">
              <img width="27" src="/mark.svg" alt="" />
              KREVENTIQ
            </strong>
            <button title="Collapse sidebar" onClick={() => expand(false)}>
              <PanelLeft />
            </button>
          </div>
          <button
            disabled={!!busy}
            className="nav new"
            onClick={() => {
              navigate();
            }}
          >
            <SquarePen />
            New chat
          </button>
          <button
            disabled={!!busy}
            className={"nav " + (insights ? "selected" : "")}
            onClick={() => {
              navigate();
              showInsights(true);
            }}
          >
            <Activity />
            Insights
          </button>
          <button
            disabled={!!busy}
            className={"nav " + (library ? "selected" : "")}
            onClick={() => {
              navigate("", true);
              void run("Loading documents…", refresh);
            }}
          >
            <Library />
            Documents <span className="ml-auto">{docs?.length ?? "–"}</span>
          </button>
          <h4>Recent chats</h4>
          <div className="grow overflow-auto">
            {!threads.length && (
              <small className="px-3">No conversations yet</small>
            )}
            {threads.map((t) => (
              <div
                key={t.id}
                className={
                  "flex items-center rounded-xl " +
                  (active === t.id ? "selected" : "")
                }
              >
                <button
                  className="nav min-w-0"
                  disabled={!!busy}
                  onClick={() => navigate(t.id)}
                >
                  <MessageSquare />
                  <span className="truncate">{t.turns[0].question}</span>
                </button>
                <button
                  disabled={!!busy}
                  title="Delete conversation"
                  onClick={() => {
                    if (
                      confirm("Delete this conversation from this browser?")
                    ) {
                      if (t.id === active) navigate();
                      persist(threads.filter((x) => x !== t));
                    }
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </div>
          <footer>
            <span className={docs ? "dot" : "dot offline"} />
            {docs
              ? hosted
                ? "Hosted workspace"
                : "Local workspace"
              : "API unavailable"}
          </footer>
        </aside>
      )}
      <main inert={mobile && sidebar}>
        {!library && !thread && <Aurora active={home} reduced={reduced} />}
        <header className="top">
          {!sidebar && (
            <button title="Open sidebar" onClick={() => expand(true)}>
              <PanelLeft />
            </button>
          )}
          <span>
            {library
              ? "Document library"
              : thread?.turns[0].question || "New chat"}
          </span>
          {thread && (
            <div className="export-report">
              <button
                aria-label="Export Markdown"
                title="Download research report"
                onClick={() => {
                  const blob = new Blob([markdownReport(thread)], {
                    type: "text/markdown;charset=utf-8",
                  });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = "kreventiq-report.md";
                  link.click();
                  URL.revokeObjectURL(url);
                }}
              >
                <Download />
                <span>Markdown</span>
              </button>
              <button
                aria-label="Download visual report"
                title="Download visual report with cited excerpts (HTML)"
                onClick={async () => {
                  try {
                    const { downloadReport } =
                      await import("./lib/visualReport");
                    downloadReport(thread);
                  } catch {
                    fail(
                      "Could not create the visual report. Please try again.",
                    );
                  }
                }}
              >
                <ChartNoAxesCombined />
                <span>Visual report</span>
              </button>
            </div>
          )}
          {!library && (
            <SourcePicker
              docs={docs ?? []}
              selected={sources}
              apply={chooseSources}
              disabled={!!busy || !docs}
            />
          )}
        </header>
        <input
          hidden
          ref={upload}
          type="file"
          accept=".pdf,.docx,.txt,.md,.markdown"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) add(f);
          }}
        />
        {insights ? (
          <Insights
            inspect={inspect}
            threads={threads}
            feedback={feedback}
            loadFeedback={loadFeedback}
            openAnswer={(id, index) => {
              reviewTarget.current = index;
              navigate(id);
            }}
            toggleReview={(id, index) =>
              persist(
                threads.map((t) =>
                  t.id !== id
                    ? t
                    : {
                        ...t,
                        turns: t.turns.map((turn, i) =>
                          i === index
                            ? { ...turn, reviewed: !turn.reviewed }
                            : turn,
                        ),
                      },
                ),
              )
            }
          />
        ) : library ? (
          <section className="library wrap overflow-auto">
            <div className="flex justify-between gap-2 flex-wrap items-center">
              <h1>Documents</h1>
              <button
                className="pill"
                disabled={!!busy}
                onClick={() => upload.current?.click()}
              >
                <Upload />
                Upload document
              </button>
            </div>
            <p className="my-4">
              PDF, DOCX, TXT or Markdown · Up to 10 MiB per file. English OCR
              runs locally on scanned PDF pages.
            </p>
            {docs?.map((d) => (
              <div key={d.source} className="doc">
                <button
                  disabled={!!busy}
                  onClick={() =>
                    void run("Loading passages…", async () =>
                      setChunks(
                        chunks[0]?.source === d.source
                          ? []
                          : await api.chunks(d.source),
                      ),
                    )
                  }
                >
                  <FileText />
                  <span>
                    {d.source}
                    <small>
                      {d.indexed_pages} indexed page(s) · {d.chunks} passages
                      {d.ocr_pages
                        ? " · OCR on " + d.ocr_pages + " page(s)"
                        : ""}
                    </small>
                  </span>
                </button>
                {d.removable && (
                  <button
                    title="Remove document"
                    disabled={!!busy}
                    onClick={() => remove(d)}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            ))}
            {chunks.length > 0 && (
              <h3 className="my-4 break-all">{chunks[0].source}</h3>
            )}
            {chunks.map((p, i) => (
              <button className="result" key={i} onClick={() => inspect(p)}>
                <small>
                  Page {p.page} · Passage {p.number}
                </small>
                {p.text}
              </button>
            ))}
          </section>
        ) : (
          <>
            {!home && (
              <div className="conversation grow overflow-auto" ref={scroll}>
                <div className="wrap">
                  {[
                    ...(thread?.turns ?? []),
                    ...(pending ? [pending] : []),
                  ].map((turn, i) => (
                    <Message
                      key={i}
                      turn={turn}
                      fresh={turn === pending || turn === latest}
                      draft={turn === pending ? pending.draft : undefined}
                      streamed={turn === latest && turn === streamed.current}
                      inspect={inspect}
                      answerId={active + ":" + i}
                      rating={feedback[active + ":" + i]}
                      rate={rate}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        {busy && !pending && (
          <p role="status" className="wrap flex items-center gap-2 py-4">
            <LoaderCircle className="animate-spin" />
            {busy}
          </p>
        )}
        <div className={"wrap relative " + (home ? "welcome" : "")}>
          {home && (
            <>
              <img
                src="/mark.svg"
                width="50"
                className="mx-auto mb-6"
                alt="KREVENTIQ"
              />
              <h1>What would you like to explore?</h1>
              <p className="subtitle">
                {tool?.help ??
                  "Ask a question or find a passage across your documents."}
              </p>
            </>
          )}
          {error && (
            <p role="alert">
              {error}{" "}
              {!docs && (
                <button onClick={() => run("Connecting…", refresh)}>
                  Reconnect
                </button>
              )}
              <button title="Dismiss" onClick={() => fail("")}>
                <X />
              </button>
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          {!library && (
            <>
              <div className="composer" ref={composer}>
                {mode === "chat" &&
                  !pending &&
                  (pinned ? (
                    <div className="context-bar pinned">
                      <Pin />
                      <span className="truncate">
                        Only {pinned.source} · p. {pinned.page} · passage{" "}
                        {pinned.number}
                      </span>
                      <button
                        aria-label="Remove passage"
                        onClick={() => {
                          pin(undefined);
                          fail("");
                        }}
                      >
                        <X />
                      </button>
                    </div>
                  ) : (
                    thread &&
                    lastChat && (
                      <button
                        className="context-bar"
                        role="switch"
                        aria-checked={!thread.independent}
                        title="Use earlier citations for follow-up questions in this chat"
                        disabled={!!busy}
                        onClick={() => {
                          persist(
                            threads.map((t) =>
                              t === thread
                                ? { ...t, independent: !t.independent }
                                : t,
                            ),
                          );
                          fail("");
                        }}
                      >
                        {thread.independent ? <Unlink /> : <Link2 />}
                        <span>
                          Follow-ups {thread.independent ? "off" : "on"}
                        </span>
                        {!thread.independent && (
                          <small className="truncate">
                            {lastChat.question}
                          </small>
                        )}
                      </button>
                    )
                  ))}
                <textarea
                  ref={input}
                  aria-label="Question"
                  rows={2}
                  maxLength={1500}
                  disabled={!!busy}
                  placeholder={
                    (tool
                      ? home
                        ? tool.sample
                        : `Ask ${tool.name} another question…`
                      : undefined) ??
                    (mode === "chat"
                      ? pinned
                        ? "Ask about this passage…"
                        : context
                          ? "Ask a follow-up or a new question…"
                          : "Ask KREVENTIQ anything…"
                      : "Search for a passage…")
                  }
                  onChange={(e) => updateDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      send();
                    }
                  }}
                />
                {automatic && hasDraft && (
                  <div className="route-preview" aria-live="polite">
                    <strong>
                      Auto /{" "}
                      {[mode, ...(route.extra ?? [])]
                        .map((m) => toolFor(m)?.name ?? "Chat")
                        .join(" + ")}
                    </strong>{" "}
                    {reason}
                  </div>
                )}
                {mode === "chronos" && (
                  <div className="date-filters">
                    <label>
                      As of{" "}
                      <input
                        type="date"
                        value={dateValue}
                        disabled={!!busy}
                        onChange={(e) => {
                          (automatic ? changeDate : setAsOf)(e.target.value);
                          fail("");
                        }}
                      />
                    </label>
                    <label>
                      Version{" "}
                      <input
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="Any"
                        value={versionValue}
                        disabled={!!busy}
                        onChange={(e) =>
                          (automatic ? changeVersion : setVersion)(
                            e.target.value.replace(/\D/g, ""),
                          )
                        }
                      />
                    </label>
                  </div>
                )}
                <div className="compose-actions flex items-center gap-2">
                  <button
                    title="Upload document to library"
                    disabled={!!busy}
                    onClick={() => upload.current?.click()}
                  >
                    {home ? <Plus /> : <Paperclip />}
                  </button>
                  <div className="modes">
                    <button
                      aria-label="Auto"
                      title="Choose a tool from the question"
                      disabled={!!busy || !!pinned}
                      aria-pressed={automatic}
                      onClick={() => setMode("auto")}
                    >
                      <Sparkles />
                      <span>Auto</span>
                    </button>
                    <button
                      aria-label="Chat"
                      disabled={!!busy}
                      aria-pressed={selection === "chat"}
                      onClick={() => setMode("chat")}
                    >
                      <MessageSquare />
                      <span>Chat</span>
                    </button>
                    <button
                      aria-label="Search"
                      disabled={!!busy}
                      aria-pressed={mode === "search"}
                      onClick={() => setMode("search")}
                    >
                      <Search />
                      <span>Search</span>
                    </button>
                    <ToolPicker
                      mode={automatic ? "chat" : mode}
                      setMode={setMode}
                      disabled={!!busy}
                    />
                  </div>
                  <button
                    title={pending ? "Stop generating" : "Send"}
                    className="send ml-auto"
                    disabled={!pending && (!hasDraft || !!busy)}
                    onClick={() =>
                      pending ? pending.controller.abort() : send()
                    }
                  >
                    {pending ? (
                      <Square size={14} fill="currentColor" />
                    ) : (
                      <ArrowUp />
                    )}
                  </button>
                </div>
              </div>
              {home && !pinned && (
                <div className="prompts">
                  {prompts.map(([Icon, label, q]) => (
                    <button
                      key={q}
                      className="pill"
                      title={q}
                      onClick={() => {
                        edit(q);
                        input.current?.focus();
                      }}
                    >
                      <Icon />
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
        {!library && (
          <small className="hint">
            {mode === "chat" && context?.kind === "follow_up"
              ? "Use [1] or [2] to refer to a specific citation. "
              : ""}
            {hosted
              ? "Hosted chat sends questions and selected excerpts to Groq. Use public documents only."
              : "Check answers against the cited pages."}
          </small>
        )}
      </main>
      {source && (
        <Evidence
          passage={source}
          close={() => inspect(undefined)}
          ask={busy || insights ? undefined : () => askAbout(source)}
        />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
