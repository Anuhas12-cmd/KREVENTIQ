import { test, expect } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import {
  completedRun,
  compareRuns,
  readBaseline,
  serializeSuite,
  type Scored,
} from "../src/lib/retrievalSuite";

const item = {
  question: "What are the library hours?",
  source: "moonleaf.pdf",
  page: 1,
};
const result = {
  status: "Pass" as const,
  time: new Date().toISOString(),
  runId: "first",
  runSize: 2,
};
const first = { ...item, result: { ...result, rank: 1 } };
const negative = {
  question: "Parking fees?",
  result: { ...result, status: "Miss" as const },
};

test("only comparable runs are scored, even when order changes", () => {
  const baseline = [first, negative];
  expect(completedRun(baseline)).toBe(true);
  expect(completedRun([first])).toBe(false);
  expect(
    completedRun([
      first,
      { ...negative, result: { ...result, runId: "other" } },
    ]),
  ).toBe(false);
  expect(
    completedRun([
      first,
      { ...negative, result: { ...result, status: "Error" } },
    ]),
  ).toBe(false);
  const current: Scored[] = [
    { ...negative, result },
    { ...first, result: { ...result, rank: 3 } },
  ];
  const delta = compareRuns(current, baseline);
  expect(delta).toMatchObject({ improved: 1, regressed: 1, unchanged: 0 });
  expect(delta.changes[1].change).toBe("Regressed");
  expect(() =>
    compareRuns([{ ...first, page: 2 }, negative], baseline),
  ).toThrow(/differ/);
  expect(() =>
    readBaseline(
      JSON.stringify({
        results: [{ ...first, result: { ...result, rank: 4 } }],
      }),
    ),
  ).toThrow();
});

test("saved baseline survives reload, shows rank drops and requires confirmation to replace or clear", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/");
  await page.evaluate(
    (t) =>
      localStorage.setItem(
        "kreventiq.retrieval-tests.v1",
        JSON.stringify([{ ...t, id: "one" }]),
      ),
    item,
  );
  const open = async () => {
    await page.reload();
    await page.getByTitle("Open sidebar").click();
    await page.getByRole("button", { name: "Insights" }).click();
  };
  await open();
  const panel = page.getByRole("region", { name: "Custom retrieval tests" });
  const baseline = panel.locator(".run-baseline");
  const run = panel.getByText("Run tests");
  await expect(baseline.getByText("Save baseline")).toBeDisabled();
  await page.route("**/api/search", (route) => route.fulfill({ json: [item] }));
  await run.click();
  await baseline.getByText("Save baseline").click();
  await expect(baseline.getByText("1 unchanged")).toBeVisible();
  await open();
  await page.route("**/api/search", (route) =>
    route.fulfill({ json: [{ ...item, page: 3 }, item] }),
  );
  await run.click();
  await expect(baseline.getByText("1 regressed")).toBeVisible();
  await expect(baseline.getByText(/Rank 1 → Rank 2/)).toBeVisible();
  await expect(baseline.getByText("1.000 → 0.500")).toBeVisible();
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await baseline.getByText("Replace baseline").click();
  await baseline.getByText("Confirm replacement").click();
  await expect(baseline.getByText("1 unchanged")).toBeVisible();
  await page.route("**/api/search", (route) => route.fulfill({ status: 503 }));
  await run.click();
  await expect(baseline.getByText("Replace baseline")).toBeDisabled();
  await expect(baseline.locator(".baseline-counts")).toHaveCount(0);
  await panel.getByText("Edit", { exact: true }).click();
  await page.getByLabel("Expected page").fill("2");
  await page.getByText("Save test").click();
  await expect(baseline).toContainText("expected results changed");
  await baseline.getByText("Clear baseline").click();
  await baseline.getByText("Confirm clear").click();
  await expect(baseline.getByText("Save baseline")).toBeDisabled();
});

test("CLI writes a reusable live report and refuses mismatched suites or overwrites", async ({}, info) => {
  const suite = info.outputPath("suite.json");
  const report = info.outputPath("report.json");
  writeFileSync(suite, serializeSuite([item]));
  const run = (...args: string[]) =>
    spawnSync(process.execPath, ["scripts/retrieval.mjs", suite, ...args], {
      encoding: "utf8",
      timeout: 15000,
    });
  expect(run("--report", report).status).toBe(0);
  const original = readFileSync(report, "utf8");
  const check = run("--baseline", report);
  expect(check.status, check.stderr).toBe(0);
  expect(JSON.parse(check.stdout).comparison.unchanged).toBe(1);
  expect(run("--report", report).status).toBe(2);
  expect(readFileSync(report, "utf8")).toBe(original);
  writeFileSync(suite, serializeSuite([{ ...item, page: 2 }]));
  expect(run("--baseline", report).status).toBe(2);
});
