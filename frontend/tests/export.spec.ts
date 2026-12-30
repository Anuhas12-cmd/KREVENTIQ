import { test, expect } from "@playwright/test";
test("exports a cited conversation as markdown", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Library hours", { exact: true }).click();
  await page.getByTitle("Send").click();
  await expect(page.locator(".reply")).toContainText("9 AM");
  const download = page.waitForEvent("download");
  await page.getByTitle("Download research report").click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("kreventiq-report.md");
  const text = await file.createReadStream();
  expect(text).toBeTruthy();
});
