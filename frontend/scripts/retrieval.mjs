import { readFile } from "node:fs/promises";
import { parseSuite, evaluate, summarize } from "../src/lib/retrievalSuite.ts";

async function main(path) {
  if (!path)
    throw new Error("Usage: node frontend/scripts/retrieval.mjs suite.json");
  const tests = parseSuite(await readFile(path, "utf8"));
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
  console.log(JSON.stringify({ summary, results }, null, 2));
  process.exitCode = summary.errors ? 2 : summary.missed ? 1 : 0;
}

main(process.argv[2]).catch((error) => {
  console.error(error.message);
  process.exitCode = 2;
});
