import { test, expect } from "@playwright/test";
import { routeQuestion } from "../src/lib/router";

test("intent routing protects citations, ambiguous comparisons and invalid dates", () => {
  for (const [question, mode] of [
    ["Summarize this document.", "chat"],
    ["Compare borrowing policies for physical books and e-books.", "chat"],
    ["Verify [1]", "chat"],
    ["Do these documents contradict each other?", "verity"],
    ["How are these concepts connected?", "neuron"],
    ["What changed between 2024 and 2025?", "chronos"],
  ])
    expect(routeQuestion(question).mode, question).toBe(mode);

  expect(routeQuestion("As of February 29, 2024").date).toBe("2024-02-29");
  expect(routeQuestion("As of 2025-02-29").date).toBeUndefined();
  expect(
    routeQuestion("Policy from 2024-01-01 to 2025-01-01").date,
  ).toBeUndefined();
  expect(routeQuestion("What is OCR used to do?").mode).toBe("chat");
  expect(routeQuestion("What was the previous borrowing limit?").mode).toBe(
    "chronos",
  );
});

test("Auto chooses each tool per question and restores the choice", async ({
  page,
}) => {
  await page.goto("/");
  const input = page.getByLabel("Question", { exact: true });
  const auto = page.getByRole("button", { name: "Auto", exact: true });
  for (const [question, mode] of [
    ["Do the book and e-book borrowing limits conflict?", "verity"],
    ["How does a member get an e-book when all copies are on loan?", "neuron"],
    ["How many books could I borrow as of 2024-05-01 version 1?", "chronos"],
  ]) {
    await input.fill(question);
    await expect(page.locator(".route-preview")).toContainText(
      new RegExp(mode, "i"),
    );
    const request = page.waitForRequest("**/api/analyze");
    await input.press("Enter");
    const body = (await request).postDataJSON();
    expect(body).toMatchObject({ question, mode });
    if (mode === "chronos")
      expect(body).toMatchObject({ as_of: "2024-05-01", version: 1 });
    await expect(input).toBeEnabled();
    await expect(page.locator(".reply h3").last()).toContainText(
      new RegExp(mode, "i"),
    );
  }
  await page.reload();
  await page.getByRole("button", { name: /Do the book and e-book/ }).click();
  await expect(auto).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".route-tag")).toHaveCount(3);
  const range = "What changed between 2024 and 2025?";
  await input.fill(range);
  await input.press("Enter");
  await expect(page.getByRole("alert")).toContainText(
    "Choose an effective date",
  );
  await expect(input).toHaveValue(range);
  await expect(page.getByLabel("As of")).toHaveValue("");
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  const stream = page.waitForRequest("**/api/chat/stream");
  await input.press("Enter");
  expect((await stream).postDataJSON().question).toBe(range);
  await expect(input).toBeEnabled();
  await expect(page.locator(".reply")).toHaveCount(4);
});

test("manual date survives a failed request and resets for a new question", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  const input = page.getByLabel("Question", { exact: true });
  const date = page.getByLabel("As of");
  await input.fill("How many books could I borrow?");
  await date.fill("2024-01-01");
  await page.getByLabel("Version").fill("2");
  expect(
    await page
      .locator(".compose-actions")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await page.route("**/api/analyze", (route) => route.abort(), { times: 1 });
  await page.getByTitle("Send").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(date).toHaveValue("2024-01-01");
  await expect(page.getByLabel("Version")).toHaveValue("2");
  await input.fill("What changed in 2025?");
  await expect(date).toHaveValue("");
  await expect(page.getByLabel("Version")).toHaveValue("");
});
