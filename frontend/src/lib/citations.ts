import { api, ApiError, type Passage } from "./api";

export type Check =
  | {
      status:
        | "Matched"
        | "Missing passage"
        | "Missing PDF"
        | "Missing document"
        | "Check failed"
        | "Multiple matches";
    }
  | { status: "Moved" | "Changed"; current: Passage };

const locationKey = (p: Passage) => p.page + ":" + p.number;

// Index a document once even if many answers cite it.
function compareDocument(name: string, rows: Passage[]) {
  const locations = new Map<string, Passage>();
  const texts = new Map<string, Passage | null>();
  for (const row of rows) {
    if (row.source !== name) continue;
    locations.set(locationKey(row), row);
    texts.set(row.text, texts.has(row.text) ? null : row);
  }
  return (saved: Passage): Check => {
    const here = locations.get(locationKey(saved));
    if (here?.text === saved.text) return { status: "Matched" };
    const elsewhere = texts.get(saved.text);
    if (elsewhere === null) return { status: "Multiple matches" };
    if (elsewhere) return { status: "Moved", current: elsewhere };
    if (here) return { status: "Changed", current: here };
    return { status: "Missing passage" };
  };
}

export async function checkCitations(passages: Passage[], signal: AbortSignal) {
  const checks = new Map<Passage, Check>();
  const groups = new Map<string, Passage[]>();
  for (const passage of passages) {
    if (!groups.has(passage.source)) groups.set(passage.source, []);
    groups.get(passage.source)!.push(passage);
  }
  for (const [name, saved] of groups) {
    signal.throwIfAborted();
    try {
      const compare = compareDocument(name, await api.chunks(name, signal));
      for (const p of saved) checks.set(p, compare(p));
    } catch (error) {
      signal.throwIfAborted();
      const missing = error instanceof ApiError && error.status === 404;
      for (const p of saved)
        checks.set(p, {
          status: missing
            ? name.toLowerCase().endsWith(".pdf")
              ? "Missing PDF"
              : "Missing document"
            : "Check failed",
        });
    }
  }
  return checks;
}
