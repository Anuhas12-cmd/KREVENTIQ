export const hosted =
  typeof window !== "undefined" &&
  !["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
const root = hosted ? "/api" : "http://127.0.0.1:8000/api";
export type Doc = {
  source: string;
  indexed_pages: number;
  ocr_pages?: number;
  chunks: number;
  removable: boolean;
};
export type Passage = {
  source: string;
  page: number;
  number: number;
  text: string;
};
export type Answer = {
  support?: "quoted" | "partial" | "insufficient";
  context_label?: string;
  resolved_question?: string;
  answer: string;
  status: "answered" | "comparison" | "insufficient_evidence";
  citations: (Passage & { id: number })[];
};
export type Tool = "verity" | "chronos" | "neuron";
export type Mode = "chat" | "search" | Tool;
export type Analysis = {
  status:
    | "unknown"
    | "agreement"
    | "conflict"
    | "distinct"
    | "revision"
    | "historical"
    | "connected";
  summary: string;
  items: {
    label: string;
    value: string;
    passage: Passage;
    effective?: string;
    expires?: string;
    version?: number;
    selected?: boolean;
    header?: Passage;
  }[];
};
export type Filters = { as_of?: string; version?: number };
type ToolResult = { mode: Tool; analysis: Analysis };
export function findings(turn: Turn) {
  return (
    turn.combined ??
    (turn.analysis ? [{ mode: turn.mode, analysis: turn.analysis }] : [])
  );
}
export type Turn = {
  combined?: ToolResult[];
  autoReason?: string;
  reviewed?: boolean;
  sources?: string[];
  question: string;
  mode: Mode;
  answer?: Answer;
  results?: Passage[];
  analysis?: Analysis;
  filters?: Filters;
};
export type Thread = {
  id: string;
  turns: Turn[];
  independent?: boolean;
  sources?: string[];
};
export type Rating = "useful" | "review";
export type ToolBenchmark = {
  passed: number;
  errors: number;
  total: number;
  results: {
    mode: Tool;
    question: string;
    expected: Analysis["status"];
    as_of: string | null;
    version: number | null;
    dated: boolean;
    expected_items: {
      source: string;
      page: number;
      number: number;
      value: string;
      selected: boolean;
    }[];
    status: "pass" | "miss" | "error";
    decision_ok?: boolean;
    evidence_ok?: boolean;
    answer?: Analysis;
    detail?: string;
  }[];
};
export type Metrics = {
  requests: number;
  evidence_rate: number;
  citation_rate: number;
  avg_latency_ms: number;
  p95_latency_ms: number;
  modes: Record<string, number>;
  recent: { mode: string; status: string; latency_ms: number }[];
  feedback: { useful: number; review: number; total: number };
};
export type Evaluation = {
  passed: number;
  total: number;
  accuracy: number;
  results: {
    id: string;
    question: string;
    status: string;
    detail: string;
    latency_ms: number;
  }[];
};
export type ChatContext = {
  kind: "passage" | "follow_up";
  passages: Passage[];
  previous_question?: string;
};

async function references(context: ChatContext) {
  const { kind, passages, previous_question } = context;
  const references = await Promise.all(
    passages.map(async ({ source, page, number, text }) => {
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(text),
      );
      const digest = Array.from(new Uint8Array(bytes), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");
      return { source, page, number, digest };
    }),
  );
  return { kind, previous_question, references };
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
async function response(path: string, init?: RequestInit) {
  const res = await fetch(root + path, init).catch(() => {
    throw new Error(
      hosted
        ? "The hosted workspace is starting or unavailable. Retry in a minute."
        : "Cannot reach KREVENTIQ. Start python backend/api.py on port 8000 and try again.",
    );
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(
      res.status,
      typeof body?.detail === "string"
        ? body.detail
        : "Request failed (" + res.status + "). Please try again.",
    );
  }
  return res;
}
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await response(path, init);
  return res.status === 204 ? (undefined as T) : res.json();
}

async function streamAnswer(
  init: RequestInit,
  append: (text: string) => void,
): Promise<Answer> {
  const res = await response("/chat/stream", init);
  if (!res.body) throw new Error("No answer stream. Please retry.");
  // HTTP chunks can split a Unicode character or contain multiple NDJSON records.
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw new Error("The answer stream ended early. Please retry.");
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop()!;
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (event.type === "word" && typeof event.text === "string")
          append(event.text);
        else if (event.type === "error") throw new Error(event.detail);
        else if (
          event.type === "final" &&
          typeof event.answer?.answer === "string" &&
          Array.isArray(event.answer.citations)
        )
          return event.answer;
        else throw new Error("Unexpected chat response. Please retry.");
      }
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}
const path = (source: string) => "/documents/" + encodeURIComponent(source);
export const api = {
  ratings: () => request<Record<string, Rating>>("/feedback"),
  feedback: (body: { rating: Rating; answer_id: string }) =>
    request<void>("/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  metrics: () => request<Metrics>("/metrics"),
  evaluate: () => request<Evaluation>("/evaluate", { method: "POST" }),
  evaluateTools: (signal: AbortSignal) =>
    request<ToolBenchmark>("/evaluate/tools", { method: "POST", signal }),
  list: () => request<Doc[]>("/documents"),
  chunks: (name: string, signal?: AbortSignal) =>
    request<Passage[]>(path(name) + "/chunks", { signal, cache: "no-store" }),
  original: (name: string) => root + path(name) + "/original",
  pdf: (p: Pick<Passage, "source" | "page">) =>
    root + path(p.source) + "/pdf#page=" + p.page,
  remove: (name: string) => request<void>(path(name), { method: "DELETE" }),
  upload: (file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<Doc>("/documents", { method: "POST", body });
  },
  ask: async (
    question: string,
    mode: Mode,
    signal: AbortSignal,
    append: (word: string) => void,
    filters?: Filters,
    context?: ChatContext,
    sources?: string[],
    extra?: Tool[],
  ): Promise<Turn> => {
    const init = {
      signal,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question,
        sources,
        context:
          mode === "chat" && context ? await references(context) : undefined,
      }),
    };
    if (mode !== "chat" && mode !== "search") {
      if (extra?.length) {
        const combined = await request<ToolResult[]>("/analyze/combined", {
          ...init,
          body: JSON.stringify({
            question,
            modes: [mode, ...extra],
            ...filters,
            sources,
          }),
        });
        return { question, mode, combined, filters, sources };
      }
      const analysis = await request<Analysis>("/analyze", {
        ...init,
        body: JSON.stringify({ question, mode, ...filters, sources }),
      });
      return { question, mode, analysis, filters, sources };
    }
    return mode === "chat"
      ? { question, mode, sources, answer: await streamAnswer(init, append) }
      : {
          question,
          mode,
          sources,
          results: await request<Passage[]>("/search", init),
        };
  },
};
