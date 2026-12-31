import { test, expect } from "@playwright/test";

test("audit checks each PDF once, compares changed text and safely handles moved references", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  const id = "83a09713-4275-4998-b3d8-b1ed776ed676";
  const citations = [
    "same",
    "old",
    "moved",
    "duplicate",
    "gone",
    "absent",
    "offline",
  ].map((text, i) => ({
    id: i + 1,
    source: i < 5 ? "sample.pdf" : text + ".pdf",
    page: i + 1,
    number: 1,
    text,
  }));
  await page.addInitScript(
    ({ id, citations }) => {
      localStorage.setItem(
        "kreventiq.history.v1",
        JSON.stringify([
          {
            id,
            turns: citations.map((c) => ({
              question: "Question " + c.id,
              mode: "chat",
              answer: { status: "answered", answer: "Answer", citations: [c] },
            })),
          },
        ]),
      );
    },
    { id, citations },
  );
  await page.route("**/api/feedback", (route) =>
    route.fulfill({
      json: Object.fromEntries(
        citations.map((_, i) => [id + ":" + i, "review"]),
      ),
    }),
  );
  let requests = 0;
  let restored = false;
  await page.route("**/api/documents/sample.pdf/chunks", (route) => {
    requests++;
    return route.fulfill({
      json: restored
        ? citations.slice(0, 5)
        : [
            citations[0],
            { ...citations[1], text: "Replacement text" },
            { ...citations[2], page: 9 },
            { ...citations[3], page: 10 },
            { ...citations[3], page: 11 },
          ],
    });
  });
  await page.route("**/api/documents/absent.pdf/chunks", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route("**/api/documents/offline.pdf/chunks", (route) =>
    route.fulfill({ status: 503 }),
  );
  await page.goto("/");
  await page.getByTitle("Open sidebar").click();
  await page.getByRole("button", { name: "Insights" }).click();
  const queue = page.getByRole("region", { name: "Review queue" });
  await queue.getByText("Check citations", { exact: true }).click();
  await expect(queue.getByText(/1 of 7 checked/)).toBeVisible();
  expect(requests).toBe(1);
  await queue.getByText("Show more").click();
  for (const status of [
    "Matched",
    "Changed",
    "Moved",
    "Multiple matches",
    "Missing passage",
    "Missing PDF",
    "Check failed",
  ]) {
    await expect(
      queue.locator(".citation-results button").filter({ hasText: status }),
    ).toBeVisible();
  }
  expect(await queue.evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(
    true,
  );
  await queue.getByLabel("Issues only").check();
  await expect(queue.getByText("Question 1", { exact: true })).toHaveCount(0);
  await queue.getByText("Show more").click();
  await queue.getByRole("button", { name: /Changed/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("old", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Replacement text")).toBeVisible();
  await expect(dialog.getByRole("link")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await queue.getByRole("button", { name: /Moved/ }).click();
  await expect(dialog.getByRole("link")).toHaveAttribute(
    "href",
    /sample.pdf\/pdf#page=9$/,
  );
  await page.keyboard.press("Escape");
  await queue.getByRole("button", { name: /Multiple matches/ }).click();
  await expect(dialog.getByText("Multiple matches")).toBeVisible();
  await expect(dialog.getByRole("link")).toHaveCount(0);
  restored = true;
  await dialog.getByText("Check again").click();
  await expect(dialog.getByText("Preview PDF")).toBeVisible();
  await page.keyboard.press("Escape");
  await queue.getByText("Recheck citations").click();
  await expect(queue.getByText(/5 of 7 checked/)).toBeVisible();
  await expect(queue.getByText("Pending 7")).toBeVisible();
});

test("queue matches live indexed evidence and opens the original PDF page", async ({
  page,
  request,
}) => {
  const response = await request.get(
    "http://127.0.0.1:8000/api/documents/moonleaf.pdf/chunks",
  );
  expect(response.ok()).toBeTruthy();
  const [passage] = await response.json();
  const id = "83a09713-4275-4998-b3d8-b1ed776ed676";
  await page.addInitScript(
    ({ id, passage }) => {
      localStorage.setItem(
        "kreventiq.history.v1",
        JSON.stringify([
          {
            id,
            turns: [
              {
                question: "Library hours?",
                mode: "chat",
                answer: {
                  status: "answered",
                  answer: "See [1]",
                  citations: [{ ...passage, id: 1 }],
                },
              },
            ],
          },
        ]),
      );
    },
    { id, passage },
  );
  await page.route("**/api/feedback", (route) =>
    route.fulfill({ json: { [id + ":0"]: "review" } }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Insights" }).click();
  await page.getByText("Check citations", { exact: true }).click();
  await page.getByRole("button", { name: /moonleaf.pdf .* Matched/ }).click();
  await expect(page.getByRole("dialog").getByRole("link")).toHaveAttribute(
    "href",
    /moonleaf.pdf\/pdf#page=1$/,
  );
});
