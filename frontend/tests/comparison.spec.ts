import { test, expect, type Page } from "@playwright/test";

const id = "83a09713-4275-4998-b3d8-b1ed776ed676";
const question = "What are the library hours?";
const saved = [
  {
    id,
    sources: ["digital_guide.pdf"],
    turns: [
      {
        mode: "chat",
        question: "When is it open?",
        sources: ["moonleaf.pdf"],
        answer: {
          status: "answered",
          resolved_question: question,
          answer: "Old hours [1]",
          citations: [
            {
              id: 1,
              source: "moonleaf.pdf",
              page: 1,
              number: 1,
              text: "Earlier wording",
            },
          ],
        },
      },
    ],
  },
];

async function openComparison(page: Page, mobile = false) {
  await page.addInitScript(
    (value) =>
      localStorage.setItem("kreventiq.history.v1", JSON.stringify(value)),
    saved,
  );
  await page.route("**/api/feedback", (route) =>
    route.fulfill({ json: { [id + ":0"]: "review" } }),
  );
  if (mobile) await page.setViewportSize({ width: 360, height: 720 });
  await page.goto("/");
  if (mobile) await page.getByTitle("Open sidebar").click();
  await page.getByRole("button", { name: "Insights" }).click();
  await page.getByRole("button", { name: "Compare answers" }).click();
  return page.getByRole("dialog", { name: "Compare answers" });
}

test("live comparison uses the saved scope, inspects evidence and exports both answers", async ({
  page,
}) => {
  const dialog = await openComparison(page);
  const request = page.waitForRequest("**/api/chat/stream");
  await dialog.getByText("Run comparison").click();
  expect((await request).postDataJSON()).toEqual({
    question,
    sources: ["moonleaf.pdf"],
  });
  await expect(dialog).toContainText("9 AM");
  await expect(dialog).toContainText("Answer text changed");
  await expect(dialog).toContainText("1 no longer cited");
  await dialog
    .locator(".answer-card")
    .last()
    .getByRole("button")
    .first()
    .click();
  await expect(
    page.getByRole("dialog", { name: "Source evidence" }),
  ).toContainText("weekdays");
  await page.keyboard.press("Escape");
  const download = page.waitForEvent("download");
  await dialog.getByText("Export comparison").click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("kreventiq-comparison.md");
  const stream = await file.createReadStream();
  let text = "";
  for await (const chunk of stream) text += chunk;
  for (const part of ["Old hours", question, "9 AM", "moonleaf.pdf, page 1"])
    expect(text).toContain(part);
  await dialog.getByLabel("Close comparison").click();
  await expect(page.getByText("Pending 1")).toBeVisible();
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem("kreventiq.history.v1")!),
    ),
  ).toEqual(saved);
});

test("mobile comparison handles unavailable sources and retries without broadening scope", async ({
  page,
}) => {
  const dialog = await openComparison(page, true);
  await page.route("**/api/chat/stream", (route) =>
    route.fulfill({
      status: 409,
      json: { detail: "Selected PDF unavailable" },
    }),
  );
  await dialog.getByText("Run comparison").click();
  await expect(dialog.getByRole("alert")).toContainText(
    "Selected PDF unavailable",
  );
  await page.route("**/api/chat/stream", (route) =>
    route.fulfill({
      body:
        JSON.stringify({
          type: "final",
          answer: {
            answer: "No answer",
            status: "insufficient_evidence",
            citations: [],
          },
        }) + "\n",
    }),
  );
  await dialog.getByText("Run comparison").click();
  await expect(dialog.getByText("Insufficient evidence")).toBeVisible();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  let release!: () => void;
  const stalled = new Promise<void>((r) => (release = r));
  await page.route("**/api/chat/stream", async (route) => {
    await stalled;
    await route.abort();
  });
  const sent = page.waitForRequest("**/api/chat/stream");
  await dialog.getByText("Run again").click();
  expect((await sent).postDataJSON().sources).toEqual(["moonleaf.pdf"]);
  await dialog.getByText("Stop comparison").click();
  await expect(dialog.getByText("Insufficient evidence")).toBeVisible();
  release();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
});
