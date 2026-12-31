import type { Mode, Tool } from "./api";

type Route = {
  mode: Exclude<Mode, "search">;
  reason: string;
  extra?: Tool[];
  date?: string;
  version?: string;
};

const months =
  "january february march april may june july august september october november december".split(
    " ",
  );
const namedDate = new RegExp(
  "\\b(" + months.join("|") + ") (\\d{1,2}),? (\\d{4})\\b",
  "g",
);

// Only prefill one complete, valid calendar date. Ranges need a user choice.
function snapshot(text: string) {
  const normalized = text.replace(namedDate, (_, month, day, year) =>
    [
      year,
      String(months.indexOf(month) + 1).padStart(2, "0"),
      day.padStart(2, "0"),
    ].join("-"),
  );
  const date = normalized.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  if (
    !date ||
    date.startsWith("0000") ||
    /\b\d{4}\b/.test(normalized.replace(date, ""))
  )
    return;
  const parsed = new Date(date + "T00:00:00Z");
  if (
    Number.isFinite(parsed.valueOf()) &&
    parsed.toISOString().startsWith(date)
  )
    return date;
}

export function routeQuestion(question: string): Route {
  const text = question.toLowerCase().trim().replace(/\s+/g, " ");
  if (/\[\d+\]/.test(text))
    return { mode: "chat", reason: "Use the referenced passage." };
  const extra: Tool[] = [];
  if (
    /\b(contradict\w*|conflicts?|conflicting|disagree\w*|inconsisten\w*|verify|fact[ -]check|compare (?:the )?(?:claims|limits)|(?:documents|sources|claims|policies) agree)\b/.test(
      text,
    )
  )
    extra.push("verity");
  if (
    /\b(connected|connections?|relationships?|related to|linked|links? between|dependenc(?:y|ies)|depends? on|trace|all copies are on loan)\b/.test(
      text,
    )
  )
    extra.push("neuron");
  if (
    /\b(as of|in effect|effective (on|in|date)|policy history|timeline|over time|(?:previous|old|former) (?:borrowing )?(?:policy|limits?|rules?)|what changed|has changed|have changed|how many books could i borrow|version \d+|v\d+)\b/.test(
      text,
    ) ||
    (/\b(policy|policies|limits?|rules?|borrow\w*|applied|changed)\b/.test(
      text,
    ) &&
      /\b(19|20)\d\d\b/.test(text))
  ) {
    const versions = [...text.matchAll(/\bv(?:ersion )?(\d{1,6})\b/g)];
    const date = snapshot(text);
    return {
      mode: "chronos",
      reason: date
        ? "Check the policy on one date."
        : "Choose one date to check the policy.",
      date,
      extra,
      version: versions.length === 1 ? versions[0][1] : undefined,
    };
  }
  const mode = extra.shift();
  if (mode)
    return {
      mode,
      extra,
      reason:
        mode === "verity"
          ? "Check claims for conflicts."
          : "Trace connections across passages.",
    };
  return { mode: "chat", reason: "Answer from your documents." };
}
