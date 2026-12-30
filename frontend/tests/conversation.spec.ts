import { test, expect, type Page } from "@playwright/test";

async function ask(page: Page, question: string) {
  const input = page.getByLabel("Question", { exact: true });
  const before = await page.locator(".reply").count();
  await input.fill(question);
  await input.press("Enter");
  await expect(page.locator(".reply")).toHaveCount(before + 1);
  return page.locator(".reply").last();
}

test("remember references, switch format, restore and reset a conversation", async ({
  page,
}) => {
  await page.goto("/");
  const first = await ask(page, "How many books can I borrow?");
  await expect(first).toContainText("5 books");
  const follow = await ask(page, "How long can I keep them?");
  await expect(follow).toContainText("14 days");
  await follow.locator("summary").click();
  await expect(follow).toContainText("How long can I keep books?");
  const shifted = await ask(page, "What about e-books?");
  await expect(shifted).toContainText("21 days");
  await expect(shifted).toContainText("digital_guide.pdf");
  const toggle = page.getByRole("switch");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await page.reload();
  await page
    .getByRole("button", { name: "How many books can I borrow?" })
    .click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  const request = page.waitForRequest("**/api/chat/stream");
  await ask(page, "What are the library hours?");
  expect((await request).postDataJSON().context).toBeUndefined();
  await page.getByRole("button", { name: "New chat" }).click();
  await expect(toggle).toHaveCount(0);
  const fresh = page.waitForRequest("**/api/chat/stream");
  await ask(page, "What are the parking fees?");
  expect((await fresh).postDataJSON().context).toBeUndefined();
});

test("mobile passage question stays scoped to its source", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/");
  await page.getByTitle("Open sidebar").click();
  await page.getByRole("button", { name: /Documents/ }).click();
  await page.getByRole("button", { name: /moonleaf.pdf/ }).click();
  await page.locator(".result").filter({ hasText: "Borrowing limit" }).click();
  await page.getByText("Ask about this passage").click();
  await expect(page.locator(".context-bar")).toContainText("moonleaf.pdf");
  const response = await ask(page, "When are they due?");
  await expect(response).toContainText("14 days");
  await response.locator(".sources button").click();
  await page.getByText("Ask about this passage").click();
  await page.getByLabel("Remove passage").click();
  await expect(page.locator(".pinned")).toHaveCount(0);
  expect(
    await page.locator("main").evaluate((n) => n.scrollWidth <= n.clientWidth),
  ).toBe(true);
});

test("comparison asks for clarification and accepts a numbered reference", async ({
  page,
}) => {
  await page.goto("/");
  const comparison = await ask(
    page,
    "Compare borrowing policies for physical books and e-books.",
  );
  await expect(comparison.locator(".sources button")).toHaveCount(2);
  const first = await comparison.locator(".sources button").first().innerText();
  const clarification = await ask(page, "When are they due?");
  await expect(clarification).toContainText("Which passage");
  const answer = await ask(page, "When are they due? [1]");
  await expect(answer).toContainText(
    first.includes("digital_guide") ? "21 days" : "14 days",
  );
});
