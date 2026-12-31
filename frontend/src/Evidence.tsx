import { tools } from "./Intelligence";
import type { Draft } from "./lib/draft";
import { Findings, toolFor } from "./Intelligence";
import {
  useSyncExternalStore,
  useLayoutEffect,
  useRef,
  useEffect,
  useState,
} from "react";
import {
  ExternalLink,
  FileText,
  X,
  MessageSquare,
  ThumbsUp,
  ThumbsDown,
} from "lucide-react";
import { api, type Passage, type Rating, type Turn } from "@/lib/api";
import { checkCitations, type Check } from "./lib/citations";

export function Evidence({
  passage,
  close,
  ask,
}: {
  passage: Passage;
  close: () => void;
  ask?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pdf = passage.source.toLowerCase().endsWith(".pdf");
  const [preview, setPreview] = useState(false);
  const [check, setCheck] = useState<Check>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setCheck(undefined);
    setPreview(false);
    checkCitations([passage], controller.signal)
      .then((results) => {
        if (!controller.signal.aborted) setCheck(results.get(passage));
      })
      .catch(() => {
        if (!controller.signal.aborted) setCheck({ status: "Check failed" });
      });
    return () => controller.abort();
  }, [passage, attempt]);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      onCancel={close}
      aria-label="Source evidence"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section className="flex flex-col gap-4 h-full p-5">
        <header className="flex justify-between items-center">
          <h2>Source evidence</h2>
          <button aria-label="Close evidence" onClick={close}>
            <X />
          </button>
        </header>
        <h3 className="break-all">
          {passage.source} · Page {passage.page}
        </h3>
        <blockquote className="overflow-auto">{passage.text}</blockquote>
        {check?.status === "Matched" ? (
          <div className="flex gap-4 flex-wrap">
            {ask && (
              <button className="pill ask-passage" onClick={ask}>
                <MessageSquare />
                Ask about this passage
              </button>
            )}
            {pdf ? (
              <>
                <button className="pill" onClick={() => setPreview(!preview)}>
                  {preview ? "Hide PDF" : "Preview PDF"}
                </button>
                <a href={api.pdf(passage)} target="_blank" rel="noreferrer">
                  Open page {passage.page} <ExternalLink />
                </a>
              </>
            ) : (
              <>
                <a href={api.original(passage.source)}>Download original</a>
                <small>
                  Page numbers follow explicit page breaks in this document.
                </small>
              </>
            )}
          </div>
        ) : (
          <div className="citation-detail" aria-live="polite">
            {!check ? (
              "Checking the current library…"
            ) : (
              <>
                <strong>{check.status}</strong>
                {check.status === "Moved" ? (
                  <>
                    <p>
                      The same text is now on page {check.current.page}, passage{" "}
                      {check.current.number}.
                    </p>
                    {pdf ? (
                      <a
                        href={api.pdf(check.current)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open current page {check.current.page} <ExternalLink />
                      </a>
                    ) : (
                      <a href={api.original(passage.source)}>
                        Download original
                      </a>
                    )}
                  </>
                ) : (
                  <>
                    {check.status === "Changed" && (
                      <>
                        <p>Current text at the saved location</p>
                        <blockquote>{check.current.text}</blockquote>
                      </>
                    )}
                    {check.status === "Multiple matches" && (
                      <p>
                        Several passages contain this text. The original
                        location could not be confirmed.
                      </p>
                    )}
                    {check.status === "Check failed" && (
                      <p>Could not reach or read the library. Try again.</p>
                    )}
                    <p>
                      {pdf ? "PDF" : "Document"} links are unavailable for the
                      saved excerpt.
                    </p>
                  </>
                )}
                <button className="pill" onClick={() => retry(attempt + 1)}>
                  Check again
                </button>
              </>
            )}
          </div>
        )}
        {pdf && preview && check?.status === "Matched" && (
          <iframe
            title="Original PDF"
            className="w-full grow min-h-52"
            src={api.pdf(passage)}
          />
        )}
      </section>
    </dialog>
  );
}

type FeedbackProps = {
  answerId: string;
  rating?: Rating;
  rate: (id: string, value: Rating) => Promise<void>;
};

function AnswerFeedback({ answerId, rating, rate }: FeedbackProps) {
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  async function submit(value: Rating) {
    setSaving(true);
    setFailed(false);
    try {
      await rate(answerId, value);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="feedback" role="group" aria-label="Answer feedback">
      <small aria-live="polite">
        {failed
          ? "Rating not saved. Try again."
          : saving
            ? "Saving…"
            : rating === "useful"
              ? "Marked useful"
              : rating === "review"
                ? "Needs review"
                : "Was this useful?"}
      </small>
      {(["useful", "review"] as const).map((value) => (
        <button
          key={value}
          title={
            value === "useful" ? "Mark answer useful" : "Mark answer for review"
          }
          aria-pressed={rating === value}
          disabled={saving || rating === value}
          onClick={() => submit(value)}
        >
          {value === "useful" ? <ThumbsUp /> : <ThumbsDown />}
        </button>
      ))}
    </div>
  );
}

export function ResponseView({
  turn,
  fresh,
  draft,
  streamed,
  inspect,
  answerId,
  rating,
  rate,
}: FeedbackProps & {
  turn: Turn;
  fresh: boolean;
  draft?: Draft;
  streamed: boolean;
  inspect: (p: Passage) => void;
}) {
  const { answer, results, analysis, filters } = turn;
  const tool = toolFor(turn.mode);
  return (
    <article
      className={fresh ? (streamed ? "fresh streamed" : "fresh") : undefined}
    >
      <p className="question">{turn.question}</p>
      {turn.sources && (
        <details className="source-note">
          <summary>
            {turn.sources.length === 1
              ? turn.sources[0]
              : turn.sources.length + " selected documents"}
          </summary>
          {turn.sources.length > 1 &&
            turn.sources.map((name) => <small key={name}>{name}</small>)}
        </details>
      )}
      {!answer && !results && !analysis && !turn.combined ? (
        draft && <LiveDraft draft={draft} mode={turn.mode} />
      ) : (
        <div className="reply" aria-live={fresh ? "polite" : "off"}>
          <h3 className="flex flex-wrap gap-2 items-center mb-3">
            <img src="/mark.svg" width="20" alt="" />
            {turn.combined
              ? "Combined answer"
              : (tool?.name ?? (answer ? "KREVENTIQ" : "Search results"))}
            {turn.autoReason && (
              <small className="route-tag" title={turn.autoReason}>
                Auto{turn.mode === "chat" ? " / Chat" : ""}
              </small>
            )}
            {filters?.as_of && (
              <small>
                {filters.as_of}
                {filters.version != null ? " · v" + filters.version : ""}
              </small>
            )}
          </h3>
          {turn.combined && (
            <div className="combined">
              {turn.combined.map(({ mode, analysis: data }) => {
                const { icon: Icon, name } = tools[mode];
                return (
                  <section key={mode} aria-label={name} className="tool-answer">
                    <h4>
                      <Icon size={16} />
                      {name}
                      {data.status === "unknown" && <small>Unresolved</small>}
                      {mode !== "chronos" && filters?.as_of && (
                        <small>All dates</small>
                      )}
                    </h4>
                    <p>{data.summary}</p>
                    {!!data.items.length && (
                      <details>
                        <summary>View evidence ({data.items.length})</summary>
                        <Findings
                          mode={mode}
                          asOf={mode === "chronos" ? filters?.as_of : undefined}
                          data={data}
                          inspect={inspect}
                          hideSummary
                        />
                      </details>
                    )}
                  </section>
                );
              })}
            </div>
          )}
          {analysis && (
            <Findings
              key={answerId}
              mode={turn.mode}
              asOf={filters?.as_of}
              data={analysis}
              inspect={inspect}
            />
          )}
          {answer?.context_label && (
            <details className="context-detail">
              <summary>Used context · {answer.context_label}</summary>
              <small>Question used for retrieval</small>
              {answer.resolved_question}
            </details>
          )}
          {answer && (
            <>
              {answer.status === "insufficient_evidence" && (
                <small>Insufficient evidence</small>
              )}
              <p className="whitespace-pre-wrap">
                {answer.answer.split(/(\[\d+\])/g).map((s, i) => {
                  const citation = answer.citations.find(
                    (c) => "[" + c.id + "]" === s,
                  );
                  return citation ? (
                    <button
                      className="citation"
                      key={i}
                      onClick={() => inspect(citation)}
                    >
                      {s}
                    </button>
                  ) : (
                    s
                  );
                })}
              </p>
              {answer.support && answer.support !== "insufficient" && (
                <div className="support-note">
                  <strong>
                    {answer.support === "quoted"
                      ? "Direct excerpt"
                      : "Generated answer"}
                  </strong>
                  <span>
                    {answer.support === "quoted"
                      ? "Wording matches the cited text."
                      : "Basic evidence checks passed. Verify the meaning in the source."}
                  </span>
                </div>
              )}
              <div className="sources flex flex-wrap gap-2 mt-4">
                {answer.citations.map((c) => (
                  <button
                    key={c.id}
                    className="pill"
                    onClick={() => inspect(c)}
                  >
                    <FileText />[{c.id}] {c.source} · p. {c.page}
                  </button>
                ))}
              </div>
              <AnswerFeedback
                key={answerId}
                answerId={answerId}
                rating={rating}
                rate={rate}
              />
            </>
          )}
          {results?.length === 0 && <p>No passages found.</p>}
          {results?.map((p, i) => (
            <button key={i} className="result" onClick={() => inspect(p)}>
              <small>
                {p.source} · Page {p.page} · Passage {p.number}
              </small>
              {p.text}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

function LiveDraft({ draft, mode }: { draft: Draft; mode: Turn["mode"] }) {
  const words = useSyncExternalStore(draft.subscribe, draft.snapshot);
  const tail = useRef<HTMLSpanElement>(null);
  // Only follow new lines while the reader is already near the bottom.
  useLayoutEffect(() => {
    const node = tail.current;
    const list = node?.closest(".conversation");
    if (!list || list.scrollHeight - list.clientHeight - list.scrollTop > 65)
      return;
    if (list.scrollHeight > list.clientHeight)
      list.scrollTop = list.scrollHeight;
  }, [words]);
  if (!words.length)
    return (
      <div className="focus-status" role="status">
        <span className="focus-orbit" aria-hidden="true">
          <i />
        </span>
        <span>
          KREVENTIQ is{" "}
          {toolFor(mode)?.verb ?? (mode === "chat" ? "focusing" : "searching")}
          <span aria-hidden="true" className="beats">
            <i>.</i>
            <i>.</i>
            <i>.</i>
          </span>
        </span>
      </div>
    );
  return (
    <div className="live-reply">
      <h3 className="flex flex-wrap gap-2 items-center mb-3">
        <img src="/mark.svg" width="20" alt="" />
        KREVENTIQ <small role="status">Draft · Checking sources</small>
      </h3>
      <p className="whitespace-pre-wrap" aria-live="off">
        <span className="citation-slot" aria-hidden="true" />{" "}
        {words.map((word, index) => (
          <span key={index}>
            {word.split("\n").map((part, line) =>
              line === 0 ? (
                part
              ) : (
                <span key={line}>
                  {"\n"}
                  <span className="citation-slot" aria-hidden="true" /> {part}
                </span>
              ),
            )}
          </span>
        ))}
        <span aria-hidden="true" ref={tail} className="live-cursor" />
      </p>
    </div>
  );
}
