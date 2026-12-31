import { test, expect } from "@playwright/test";

test("source picker scopes a chat and keeps its selection", async ({
  page,
}) => {
  await page.goto("/");
  const picker = page.getByRole("button", { name: /Choose sources/ });
  await picker.click();
  await expect(
    page.getByRole("dialog", { name: "Choose sources" }),
  ).toContainText("digital_guide.pdf");
  await page.getByRole("button", { name: /moonleaf.pdf/ }).click();
  await page.getByRole("button", { name: /digital_guide.pdf/ }).click();
  await page.getByRole("button", { name: "Apply sources" }).click();
  await expect(picker).toContainText("2 documents");
  await page.getByText("Library hours", { exact: true }).click();
  await page.getByTitle("Send").click();
  await expect(page.locator(".reply")).toContainText("9 AM");
  await expect(page.locator(".source-note")).toContainText(
    "2 selected documents",
  );
  const request = page.waitForRequest("**/api/chat/stream");
  await page.getByLabel("Question").fill("How many e-books can I borrow?");
  await page.getByLabel("Question").press("Enter");
  expect((await request).postDataJSON().sources).toEqual([
    "digital_guide.pdf",
    "moonleaf.pdf",
  ]);
  await expect(page.locator(".reply").last()).toContainText("3 e-books");
});

test("one selected source limits search and supports keyboard close", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await page.getByRole("button", { name: /Choose sources/ }).click();
  const dialog = page.getByRole("dialog", { name: "Choose sources" });
  await dialog.getByRole("button", { name: /digital_guide.pdf/ }).click();
  await dialog.getByRole("button", { name: /moonleaf.pdf/ }).click();
  await dialog.getByRole("button", { name: "Apply sources" }).click();
  await expect(
    page.getByRole("button", { name: "Choose sources, 2 documents" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Choose sources/ }).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: /Choose sources/ }).click();
  await dialog.getByRole("button", { name: "All documents" }).click();
  await dialog.getByRole("button", { name: "Apply sources" }).click();
  await expect(
    page.getByRole("button", { name: "Choose sources, All documents" }),
  ).toBeVisible();
  expect(
    await page.locator("main").evaluate((n) => n.scrollWidth <= n.clientWidth),
  ).toBe(true);
});
