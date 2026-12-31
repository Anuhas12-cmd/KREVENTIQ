import { test, expect } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import {
  evaluate,
  parseSuite,
  serializeSuite,
  summarize,
} from "../src/lib/retrievalSuite";

const positive = {
  question: "Library hours?",
  source: "moonleaf.pdf",
  page: 1,
};
const negative = { question: "Parking fees?" };

test("scoring separates ranked hits, no results, errors and skipped questions", () => {
  const rows = [{ source: "other.pdf", page: 1 }, positive];
  const scored = [
    { ...positive, result: evaluate(positive, rows) },
    { ...positive, result: evaluate(positive, [rows[0], rows[0], ...rows]) },
    { ...negative, result: evaluate(negative, []) },
    { ...negative, result: evaluate(negative, rows) },
    { ...positive, result: { status: "Error" as const, time: "" } },
    negative,
  ];
  expect(summarize(scored)).toEqual({
    passed: 2,
    missed: 2,
    untested: 1,
    errors: 1,
    hitAt3: 0.5,
    mrrAt3: 0.25,
    noResultAccuracy: 0.5,
  });
  expect(summarize([]).hitAt3).toBeNull();
  expect(() => evaluate(positive, [null])).toThrow();
  for (const bad of [
    { question: "missing expectation" },
    { ...positive, page: 0 },
    { ...positive, source: "../bad.pdf" },
    { ...negative, source: null, page: 2 },
  ]) {
    expect(() =>
      parseSuite(JSON.stringify({ version: 1, tests: [positive, bad] })),
    ).toThrow("Invalid test 2");
  }
});

test("mobile suite preview, merge, validation and export preserve existing scores", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await page.getByTitle("Open sidebar").click();
  await page.getByRole("button", { name: "Insights" }).click();
  const panel = page.getByRole("region", { name: "Custom retrieval tests" });
  async function upload(text: string) {
    const choosing = page.waitForEvent("filechooser");
    await panel.getByText("Import tests").click();
    await (
      await choosing
    ).setFiles({
      name: "suite.json",
      mimeType: "application/json",
      buffer: Buffer.from(text),
    });
  }
  await upload(serializeSuite([positive, positive]));
  await expect(panel.getByText("1 new · 0 already saved")).toBeVisible();
  await expect(panel.locator(".test-row")).toHaveCount(0);
  await panel.getByText("Add to suite").click();
  await page.route("**/api/search", (route) =>
    route.fulfill({
      json: [{ source: "digital_guide.pdf", page: 1 }, positive],
    }),
  );
  await panel.getByText("Run tests").click();
  await expect(panel.getByText(/Pass · Rank 2/)).toBeVisible();
  await expect(panel.locator(".suite-stats")).toContainText("0.500");
  await upload(JSON.stringify({ version: 1, tests: [positive, {}] }));
  await expect(panel.getByRole("alert")).toContainText("Invalid test 2");
  await upload(serializeSuite([positive, negative]));
  await expect(panel.getByText("1 new · 1 already saved")).toBeVisible();
  await panel.getByText("Add to suite").click();
  await expect(panel.getByText(/Pass · Rank 2/)).toBeVisible();
  await expect(panel.locator(".test-row")).toHaveCount(2);
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  const download = page.waitForEvent("download");
  await panel.getByText("Export tests").click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("kreventiq-tests.json");
  let text = "";
  for await (const chunk of await file.createReadStream()) text += chunk;
  expect(JSON.parse(text)).toEqual({
    version: 1,
    tests: [positive, { ...negative, source: null }],
  });
});

test("CLI distinguishes a live match, a miss and invalid input", async ({}, info) => {
  const path = info.outputPath("cases.json");
  function run(content: string) {
    writeFileSync(path, content);
    return spawnSync(process.execPath, ["scripts/retrieval.mjs", path], {
      encoding: "utf8",
      timeout: 15000,
    });
  }
  const live = run(
    serializeSuite([{ ...positive, question: "What are the library hours?" }]),
  );
  expect(live.status, live.stderr).toBe(0);
  expect(JSON.parse(live.stdout).summary.hitAt3).toBe(1);
  const miss = run(serializeSuite([{ ...positive, page: 9999 }]));
  expect(miss.status).toBe(1);
  expect(JSON.parse(miss.stdout).summary.missed).toBe(1);
  expect(run("invalid").status).toBe(2);
});
