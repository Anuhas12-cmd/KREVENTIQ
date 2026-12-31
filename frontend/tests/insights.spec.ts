import { test, expect } from "@playwright/test";
test("insights shows local quality metrics", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Insights" }).click();
  await expect(
    page.getByRole("heading", { name: "Retrieval insights" }),
  ).toBeVisible();
  await expect(page.getByText("Quality benchmark")).toBeVisible();
  await expect(page.getByText(/5\/5|4\/5/)).toBeVisible();
  await expect(page.getByText("Telemetry stays")).toBeVisible();
});
test("insights works on a narrow viewport", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/");
  await page.getByTitle("Open sidebar").click();
  await page.getByRole("button", { name: "Insights" }).click();
  await expect(
    page.getByRole("heading", { name: "Retrieval insights" }),
  ).toBeVisible();
  expect(
    await page.locator("main").evaluate((n) => n.scrollWidth <= n.clientWidth),
  ).toBe(true);
});

test("live intelligence checks show cited decisions and export on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/");
  await page.getByTitle("Open sidebar").click();
  await page.getByRole("button", { name: "Insights" }).click();
  const panel = page.getByRole("region", { name: "Intelligence benchmark" });
  await panel.getByText("Run tool checks").click();
  await expect(panel.getByText(/9 of 9 passed/)).toBeVisible();
  await panel.locator("summary").filter({ hasText: "loan periods" }).click();
  await expect(panel.getByText(/14 days · moonleaf.pdf/)).toBeVisible();
  await panel.locator("summary").filter({ hasText: "2024-12-31" }).click();
  await panel.getByText(/Selected · 4 books/).click();
  const excerpt = panel.locator(".tool-quote[open] blockquote");
  await expect(excerpt).toBeVisible();
  await expect(excerpt).toContainText("Members may borrow up to 4 books");
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  const download = page.waitForEvent("download");
  await panel.getByText("Download results").click();
  const file = await download;
  let content = "";
  for await (const chunk of await file.createReadStream()) content += chunk;
  const report = JSON.parse(content);
  expect(report.passed).toBe(9);
  expect(report.results[7].answer.items).toHaveLength(4);
});

test("tool benchmark can retry API failures and expose a citation mismatch", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Insights" }).click();
  const panel = page.getByRole("region", { name: "Intelligence benchmark" });
  await page.route("**/api/evaluate/tools", (route) =>
    route.fulfill({ status: 503, json: { detail: "Unavailable" } }),
  );
  await panel.getByText("Run tool checks").click();
  await expect(panel.getByRole("alert")).toHaveText("Unavailable");
  await page.route("**/api/evaluate/tools", (route) =>
    route.fulfill({
      json: {
        passed: 0,
        total: 1,
        errors: 0,
        results: [
          {
            mode: "neuron",
            question: "Missing path",
            expected: "unknown",
            expected_items: [],
            status: "miss",
            decision_ok: true,
            evidence_ok: false,
            answer: {
              status: "unknown",
              summary: "Unexpected evidence",
              items: [],
            },
          },
        ],
      },
    }),
  );
  await panel.getByText("Run tool checks").click();
  await panel.getByText(/Missing path/).click();
  await expect(panel.getByText("Evidence · mismatch")).toBeVisible();
  await expect(panel.getByRole("alert")).toHaveCount(0);
});
