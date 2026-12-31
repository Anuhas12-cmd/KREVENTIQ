export type Expectation = { question: string; source?: string; page?: number };
export type Result = {
  status: "Pass" | "Miss" | "Error";
  rank?: number;
  message?: string;
  time: string;
};

export function testKey(t: Expectation) {
  return JSON.stringify([t.question, t.source, t.page]);
}

export function serializeSuite(tests: Expectation[]) {
  return JSON.stringify(
    {
      version: 1,
      tests: tests.map(({ question, source, page }) => ({
        question,
        source: source ?? null,
        page,
      })),
    },
    null,
    2,
  );
}

export function parseSuite(text: string): Expectation[] {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Choose a valid JSON test file.");
  }
  if (data?.version !== 1 || !Array.isArray(data.tests) || !data.tests.length)
    throw new Error("Expected a version 1 suite with at least one test.");
  const unique = new Map<string, Expectation>();
  for (const [index, row] of data.tests.entries()) {
    if (
      !row ||
      typeof row.question !== "string" ||
      !row.question.trim() ||
      row.question.trim().length > 1500 ||
      (row.source !== null &&
        (typeof row.source !== "string" ||
          row.source.length > 180 ||
          !/^[^\\/\x00-\x1f]+\.pdf$/i.test(row.source))) ||
      (row.page !== undefined &&
        (!row.source || !Number.isSafeInteger(row.page) || row.page < 1)) ||
      Object.keys(row).some((k) => !["question", "source", "page"].includes(k))
    )
      throw new Error(
        "Invalid test " +
          (index + 1) +
          ". Check the question, PDF name and optional page.",
      );
    const test = {
      question: row.question.trim(),
      source: row.source ?? undefined,
      page: row.page,
    };
    unique.set(testKey(test), test);
  }
  return [...unique.values()];
}

export function evaluate(test: Expectation, rows: unknown): Result {
  if (
    !Array.isArray(rows) ||
    rows.some(
      (p) =>
        typeof p?.source !== "string" ||
        !Number.isInteger(p.page) ||
        p.page < 1,
    )
  )
    throw new Error("Invalid search results.");
  const rank =
    rows
      .slice(0, 3)
      .findIndex(
        (p) => p.source === test.source && (!test.page || test.page === p.page),
      ) + 1;
  const pass = test.source ? rank > 0 : rows.length === 0;
  return {
    status: pass ? "Pass" : "Miss",
    rank: rank || undefined,
    time: new Date().toISOString(),
  };
}

export function summarize(tests: (Expectation & { result?: Result })[]) {
  const scored = tests.filter((t) => t.result && t.result.status !== "Error");
  const positives = scored.filter((t) => t.source);
  const negatives = scored.filter((t) => !t.source);
  const passed = (rows: typeof scored) =>
    rows.filter((t) => t.result?.status === "Pass").length;
  return {
    passed: passed(scored),
    missed: scored.length - passed(scored),
    errors: tests.filter((t) => t.result?.status === "Error").length,
    untested: tests.filter((t) => !t.result).length,
    hitAt3: positives.length ? passed(positives) / positives.length : null,
    mrrAt3: positives.length
      ? positives.reduce(
          (n, t) => n + (t.result?.rank ? 1 / t.result.rank : 0),
          0,
        ) / positives.length
      : null,
    noResultAccuracy: negatives.length
      ? passed(negatives) / negatives.length
      : null,
  };
}
