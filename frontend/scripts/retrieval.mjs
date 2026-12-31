import { readFile, writeFile } from "node:fs/promises";
import {
  parseSuite,
  evaluate,
  summarize,
  readBaseline,
  sameSuite,
  compareRuns,
} from "../src/lib/retrievalSuite.ts";

async function main(path, ...args) {
  const options = new Map();
  const usage =
    "Usage: node frontend/scripts/retrieval.mjs suite.json [--baseline previous.json] [--report new.json]";
  if (!path) throw new Error(usage);
  for (let i = 0; i < args.length; i += 2) {
    if (
      !["--baseline", "--report"].includes(args[i]) ||
      !args[i + 1] ||
      options.has(args[i])
    )
      throw new Error(usage);
    options.set(args[i], args[i + 1]);
  }
  const tests = parseSuite(await readFile(path, "utf8"));
  const baseline = options.has("--baseline")
    ? readBaseline(await readFile(options.get("--baseline"), "utf8"))
    : null;
  if (baseline && !sameSuite(tests, baseline))
    throw new Error(
      "Baseline questions or expectations differ from the current suite.",
    );
  const results = [];
  for (const test of tests) {
    let result;
    try {
      const response = await fetch("http://127.0.0.1:8000/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: test.question }),
        signal: AbortSignal.timeout(60000),
        redirect: "error",
      });
      if (!response.ok)
        throw new Error("Search returned HTTP " + response.status);
      result = evaluate(test, await response.json());
    } catch (error) {
      result = {
        status: "Error",
        message: error.message,
        time: new Date().toISOString(),
      };
    }
    results.push({ ...test, result });
  }
  const summary = summarize(results);
  const comparison =
    baseline && !summary.errors ? compareRuns(results, baseline) : undefined;
  const output = JSON.stringify({ summary, results, comparison }, null, 2);
  if (options.has("--report"))
    await writeFile(options.get("--report"), output + "\n", { flag: "wx" });
  console.log(output);
  process.exitCode = summary.errors
    ? 2
    : summary.missed || comparison?.regressed
      ? 1
      : 0;
}

main(...process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 2;
});
