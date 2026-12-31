import { test, expect } from "@playwright/test";

test("support label and accessible citations survive reload on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  const question = "How many books can I borrow?";
  await page.getByLabel("Question", { exact: true }).fill(question);
  await page.getByTitle("Send").click();
  await expect(page.locator(".support-note")).toContainText(
    /Direct excerpt|Generated answer/,
  );
  await page.reload();
  await page.getByTitle("Open sidebar").click();
  await page.getByRole("button", { name: question }).click();
  await expect(page.locator(".support-note")).toBeVisible();
  expect(
    await page
      .locator("main")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await page.locator(".sources button").first().click();
  await expect(page.getByRole("dialog")).toContainText("5 books");
});
