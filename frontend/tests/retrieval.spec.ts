import { test, expect } from "@playwright/test";

test("retrieval tests search the full library and persist rank changes", async ({
  page,
}) => {
  await page.goto("/");
  const insights = page.getByRole("button", { name: "Insights" });
  await insights.click();
  const panel = page.getByRole("region", { name: "Custom retrieval tests" });
  const editor = page.getByRole("dialog", { name: "Retrieval test" });
  await panel.getByText("Add test").click();
  await editor.getByLabel("Test question").fill("What are the library hours?");
  await editor.getByLabel("Expected result").selectOption("moonleaf.pdf");
  await editor.getByLabel("Expected page").fill("1");
  await editor.getByText("Save test").click();
  const request = page.waitForRequest("**/api/search");
  await panel.getByText("Run tests").click();
  expect((await request).postDataJSON()).toEqual({
    question: "What are the library hours?",
  });
  await expect(panel.getByText(/Pass · Rank 1/)).toBeVisible();
  await panel.getByRole("button", { name: /#1 moonleaf/ }).click();
  await expect(page.getByRole("dialog")).toContainText("weekdays");
  await page.keyboard.press("Escape");
  await page.reload();
  await insights.click();
  await expect(panel.getByText(/Pass · Rank 1/)).toBeVisible();
  await page.route("**/api/search", (route) =>
    route.fulfill({
      json: [{ source: "moonleaf.pdf", page: 2, number: 1, text: "other" }],
    }),
  );
  await panel.getByText("Run tests").click();
  await expect(panel.getByText("Previously Pass · Rank 1")).toBeVisible();
  await expect(panel.getByText("Miss", { exact: true })).toBeVisible();
  await panel.getByText("Edit", { exact: true }).click();
  await editor.getByLabel("Expected page").fill("2");
  await editor.getByText("Save test").click();
  await expect(panel.getByText("Untested", { exact: true })).toBeVisible();
  await panel.getByText("Remove", { exact: true }).click();
  await panel.getByText("Confirm removal").click();
  await expect(panel.getByText("Run tests")).toBeDisabled();
});

test("mobile review question becomes a negative test and failures stay separate", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  const id = crypto.randomUUID();
  await page.addInitScript(
    (id) =>
      localStorage.setItem(
        "kreventiq.history.v1",
        JSON.stringify([
          {
            id,
            turns: [
              {
                mode: "chat",
                question: "What about it?",
                answer: {
                  answer: "Unknown",
                  status: "insufficient_evidence",
                  resolved_question: "Parking fees?",
                  citations: [],
                },
              },
            ],
          },
        ]),
      ),
    id,
  );
  await page.route("**/api/feedback", (route) =>
    route.fulfill({ json: { [id + ":0"]: "review" } }),
  );
  await page.goto("/");
  await page.getByTitle("Open sidebar").click();
  await page.getByRole("button", { name: "Insights" }).click();
  await page.getByText("Create test", { exact: true }).click();
  const editor = page.getByRole("dialog");
  await expect(editor.getByLabel("Test question")).toHaveValue("Parking fees?");
  await editor
    .getByLabel("Expected result")
    .selectOption({ label: "No passages" });
  await editor.getByText("Save test").click();
  const panel = page.getByRole("region", { name: "Custom retrieval tests" });
  await page.route("**/api/search", (route) => route.fulfill({ json: [] }));
  await panel.getByText("Run tests").click();
  await expect(panel.getByText("Pass", { exact: true })).toBeVisible();
  await page.route("**/api/search", (route) => route.fulfill({ status: 503 }));
  await panel.getByText("Run tests").click();
  await expect(panel.getByText("Error", { exact: true })).toBeVisible();
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
});

test("duplicates are blocked and stopping a batch preserves only finished results", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Insights" }).click();
  const panel = page.getByRole("region", { name: "Custom retrieval tests" });
  const dialog = page.getByRole("dialog", { name: "Retrieval test" });
  for (let i = 0; i < 2; i++) {
    await panel.getByText("Add test").click();
    await dialog.getByLabel("Test question").fill("Parking fees?");
    await dialog
      .getByLabel("Expected result")
      .selectOption({ label: "No passages" });
    await dialog.getByText("Save test").click();
    if (i === 1) {
      await expect(dialog.getByRole("alert")).toContainText("already saved");
      await dialog.getByLabel("Test question").fill("Parking permit?");
      await dialog.getByText("Save test").click();
    }
    await expect(dialog).toBeHidden();
  }
  let release!: () => void;
  const stalled = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/search", async (route) => {
    if (route.request().postDataJSON().question === "Parking fees?")
      return route.fulfill({ json: [] });
    await stalled;
    await route.abort();
  });
  await panel.getByText("Run tests").click();
  await expect(panel.getByText("Testing 2 of 2")).toBeVisible();
  await panel.getByText("Stop tests").click();
  release();
  await expect(
    panel.getByText(/1 passed .* 0 errors .* 1 untested/),
  ).toBeVisible();
});
