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
