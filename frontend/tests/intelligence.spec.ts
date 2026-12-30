import { test, expect } from "@playwright/test";

test("Verity compares formats and opens a source", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Intelligence tool/ }).click();
  await page.getByRole("menuitemradio", { name: /Verity/ }).click();
  await page.getByText("Compare limits").click();
  await page.getByTitle("Send").click();
  await expect(page.locator(".findings")).toContainText("Different scopes");
  await expect(page.locator(".finding")).toHaveCount(2);
  await page.locator(".finding").filter({ hasText: "3 e-books" }).click();
  await expect(page.getByRole("dialog")).toContainText("digital_guide.pdf");
  await page.keyboard.press("Escape");
  await page.reload();
  await page.getByRole("button", { name: /Do the book and e-book/ }).click();
  await expect(page.locator(".findings")).toContainText("5 books");
  await expect(
    page.getByRole("button", { name: "Intelligence tool, Verity" }),
  ).toBeVisible();
});

test("Chronos protects undated history and keeps the mobile toolbar usable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  await page.getByRole("button", { name: /Intelligence tool/ }).click();
  await page.getByRole("menuitemradio", { name: /Chronos/ }).click();
  await page.getByText("Check past limits").click();
  await page.getByTitle("Send").click();
  await expect(page.getByRole("alert")).toContainText(
    "Choose an effective date",
  );
  await page.getByLabel("As of").fill("2024-05-01");
  await page.getByLabel("Version").fill("1");
  await page.getByTitle("Send").click();
  await expect(page.locator(".findings")).toContainText("Undated");
  await expect(page.locator(".reply h3")).toContainText("2024-05-01 · v1");
  expect(
    await page
      .locator("main")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(page.getByLabel("As of")).toHaveCount(0);
});

test("Neuron follows the waiting list across two chunks", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Intelligence tool/ }).click();
  await page.getByRole("menuitemradio", { name: /Neuron/ }).click();
  await page.getByText("Trace an e-book hold").click();
  await page.getByLabel("Question").press("Enter");
  await expect(page.locator(".finding")).toHaveCount(4);
  await expect(page.locator(".finding").last()).toContainText("48 hours");
  await page.locator(".finding").last().click();
  await expect(page.getByRole("dialog")).toContainText("waiting list");
});
test("tool menu supports keyboard selection, escape and outside dismissal", async ({
  page,
}) => {
  await page.goto("/");
  const picker = page.getByRole("button", { name: /Intelligence tool/ });
  await picker.focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await expect(
    page.getByRole("menuitemradio", { name: /Verity/ }),
  ).toBeFocused();
  await page.keyboard.press("End");
  await expect(
    page.getByRole("menuitemradio", { name: /Neuron/ }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(picker).toHaveText("Neuron");
  await expect(picker).toBeFocused();
  await picker.click();
  await expect(
    page.getByRole("menuitemradio", { name: /Neuron/ }),
  ).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(picker).toBeFocused();
  await picker.click();
  await page.locator("header.top").click();
  await expect(menu).toBeHidden();
  await expect(picker).toHaveText("Neuron");
});
