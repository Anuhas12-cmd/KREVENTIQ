export type Expectation = { question: string; source?: string; page?: number };
export type Result = {
  runId?: string;
  runSize?: number;
  status: "Pass" | "Miss" | "Error";
  rank?: number;
  message?: string;
  time: string;
};

export type Scored = Expectation & { result: Result };

export function completedRun(
  tests: (Expectation & { result?: Result })[],
): tests is Scored[] {
  const id = tests[0]?.result?.runId;
  return (
    !!id &&
    tests.every(
      ({ result }) =>
        result?.runId === id &&
        result.runSize === tests.length &&
        result.status !== "Error",
    )
  );
}

export function readBaseline(text: string): Scored[] {
  const rows = JSON.parse(text)?.results;
  const invalid = "Expected a complete retrieval report without errors.";
  if (!Array.isArray(rows) || !rows.length) throw new Error(invalid);
  const tests = parseSuite(serializeSuite(rows));
  if (tests.length !== rows.length) throw new Error(invalid);
  return tests.map((test, i) => {
    const result = rows[i].result;
    if (
      !result ||
      !["Pass", "Miss"].includes(result.status) ||
      (test.source && result.status === "Pass"
        ? ![1, 2, 3].includes(result.rank)
        : result.rank !== undefined) ||
      typeof result.time !== "string" ||
      !Number.isFinite(Date.parse(result.time))
    )
      throw new Error(invalid);
    return { ...test, result };
  });
}

export function sameSuite(tests: Expectation[], baseline: Expectation[]) {
  const keys = new Set(baseline.map(testKey));
  return (
    tests.length === keys.size &&
    new Set(tests.map(testKey)).size === tests.length &&
    tests.every((t) => keys.has(testKey(t)))
  );
}

function score(result: Result) {
  return result.status === "Pass" ? 1 / (result.rank ?? 1) : 0;
}

export function compareRuns(current: Scored[], baseline: Scored[]) {
  if (!sameSuite(current, baseline))
    throw new Error(
      "Baseline questions or expectations differ from the current suite.",
    );
  const prior = new Map(baseline.map((t) => [testKey(t), t.result]));
  const changes = current.map((test) => {
    const before = prior.get(testKey(test))!;
    const delta = score(test.result) - score(before);
    return {
      question: test.question,
      source: test.source,
      page: test.page,
      before,
      after: test.result,
      change: delta > 0 ? "Improved" : delta < 0 ? "Regressed" : "Unchanged",
    };
  });
  return {
    improved: changes.filter((c) => c.change === "Improved").length,
    regressed: changes.filter((c) => c.change === "Regressed").length,
    unchanged: changes.filter((c) => c.change === "Unchanged").length,
    baseline: summarize(baseline),
    changes,
  };
}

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
          !/^[^\\/\x00-\x1f]+\.(pdf|docx|txt|md|markdown)$/i.test(
            row.source,
          ))) ||
      (row.page !== undefined &&
        (!row.source || !Number.isSafeInteger(row.page) || row.page < 1)) ||
      Object.keys(row).some((k) => !["question", "source", "page"].includes(k))
    )
      throw new Error(
        "Invalid test " +
          (index + 1) +
          ". Check the question, document name and optional page.",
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
