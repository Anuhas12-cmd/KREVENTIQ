import { test, expect, type Page } from "@playwright/test";

async function ask(page: Page, tool: string, prompt: string) {
  await page.goto("/");
  await page.getByRole("button", { name: /Intelligence tool/ }).click();
  await page.getByRole("menuitemradio", { name: new RegExp(tool) }).click();
  await page.getByText(prompt, { exact: true }).click();
  if (tool === "Chronos") await page.getByLabel("As of").fill("2024-12-31");
  await page.getByTitle("Send", { exact: true }).click();
  await expect(page.locator(".findings")).toBeVisible();
}
async function fits(page: Page) {
  expect(
    await page
      .locator(".evidence-visual")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
}

test("Verity compares real counts and preserves list and evidence", async ({
  page,
}) => {
  await ask(page, "Verity", "Compare limits");
  await page.getByRole("button", { name: "Claim chart" }).click();
  const bars = page.locator(".visual-claim");
  await expect(bars).toHaveCount(2);
  const digital = bars.filter({ hasText: "3 e-books" });
  await expect(digital.locator(".claim-scale div")).toHaveAttribute(
    "style",
    /60%/,
  );
  await digital.getByRole("button").click();
  await expect(page.getByRole("dialog")).toContainText("digital_guide.pdf");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.locator(".finding")).toHaveCount(2);
});

test("mobile Neuron lets keyboard users follow an edge to the right passage", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ask(page, "Neuron", "Trace an e-book hold");
  await page.getByRole("button", { name: "Connection map" }).click();
  await expect(page.locator(".evidence-visual")).toHaveCSS(
    "animation-name",
    "none",
  );
  const last = page.getByRole("button", {
    name: "Waiting list to Claim window",
  });
  await last.press("Enter");
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".edge-detail")).toContainText("48 hours");
  await fits(page);
  await page.locator(".edge-detail button").click();
  await expect(page.getByRole("dialog")).toContainText("waiting list");
});

test("Chronos keeps undated evidence separate", async ({ page }) => {
  await ask(page, "Chronos", "Check past limits");
  await page.getByRole("button", { name: "Timeline" }).click();
  await expect(page.locator(".undated-events")).toContainText("Undated");
  await expect(page.locator(".timeline-marker")).toHaveCount(0);
});

test("timeline orders real policy samples and shows date provenance", async ({
  page,
  request,
}) => {
  const checks = await (
    await request.post("http://127.0.0.1:8000/api/evaluate/tools")
  ).json();
  const sample = checks.results.find(
    (r: { as_of: string }) => r.as_of === "2024-12-31",
  );
  const revision = sample.answer.items.find(
    (r: { selected: boolean }) => r.selected,
  );
  revision.header = { ...revision.passage, page: 5, text: "Test date source" };
  await page.route("**/api/analyze", (route) =>
    route.fulfill({ json: sample.answer }),
  );
  await page.setViewportSize({ width: 360, height: 740 });
  await ask(page, "Chronos", "Check past limits");
  await page.getByRole("button", { name: "Timeline" }).click();
  await expect(page.locator(".policy-line > *")).toHaveText([
    /Selected.*4 books/,
    /As of 2024-12-31/,
    /7 books/,
  ]);
  await fits(page);
  await page.getByRole("button", { name: /Date source/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Test date source");
});

test("Verity normalizes times and suppresses bars for incompatible quantities", async ({
  page,
}) => {
  const item = (value: string) => ({
    value,
    label: "Time",
    passage: { source: "rules.pdf", page: 1, number: 1, text: "test" },
  });
  let values = ["1 hour", "30 minutes"];
  await page.route("**/api/analyze", (route) =>
    route.fulfill({
      json: {
        status: "distinct",
        summary: "Comparison",
        items: values.map(item),
      },
    }),
  );
  await ask(page, "Verity", "Compare limits");
  await page.getByRole("button", { name: "Claim chart" }).click();
  await expect(page.locator(".claim-scale div").last()).toHaveAttribute(
    "style",
    /50%/,
  );
  values = ["1 hour", "3 books"];
  await ask(page, "Verity", "Compare limits");
  await page.getByRole("button", { name: "Claim chart" }).click();
  await expect(page.locator(".visual-claim")).toHaveCount(2);
  await expect(page.locator(".claim-scale")).toHaveCount(0);
});
