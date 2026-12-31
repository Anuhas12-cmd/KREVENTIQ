import { test, expect } from "@playwright/test";
import { routeQuestion } from "../src/lib/router";

const question =
  "As of 2024-05-01, do book and e-book limits conflict and how are members connected to the waiting list?";

test("Auto detects multiple goals while protecting citation follow-ups", () => {
  expect(
    routeQuestion("Verify the limits and trace the waiting list"),
  ).toMatchObject({ mode: "verity", extra: ["neuron"] });
  expect(routeQuestion("Verify [1] and trace the path").mode).toBe("chat");
});

test("one combined response keeps tool evidence in history and reports", async ({
  page,
}) => {
  await page.goto("/");
  const input = page.getByLabel("Question", { exact: true });
  await input.fill(question);
  await expect(page.locator(".route-preview")).toContainText(
    "Chronos + Verity + Neuron",
  );
  const request = page.waitForRequest("**/api/analyze/combined");
  await input.press("Enter");
  expect((await request).postDataJSON()).toEqual({
    question,
    modes: ["chronos", "verity", "neuron"],
    as_of: "2024-05-01",
  });
  await expect(page.locator(".tool-answer")).toHaveCount(3);
  await expect(page.locator(".reply")).toHaveCount(1);
  await expect(page.locator(".tool-answer").first()).toContainText(
    "Unresolved",
  );
  const neuron = page.getByRole("region", { name: "Neuron" });
  await expect(neuron.locator("p")).toContainText("48 hours");
  await neuron.locator("summary").click();
  await neuron.locator(".finding").last().click();
  await expect(page.getByRole("dialog")).toContainText("waiting list");
  await page.keyboard.press("Escape");
  await page.reload();
  await page.getByRole("button", { name: /As of 2024-05-01/ }).click();
  await expect(page.locator(".tool-answer")).toHaveCount(3);
  for (const button of [
    page.getByTitle("Download research report"),
    page.getByRole("button", { name: "Download visual report" }),
  ]) {
    const download = page.waitForEvent("download");
    await button.click();
    let report = "";
    for await (const chunk of await (await download).createReadStream())
      report += chunk;
    for (const text of [
      "Chronos",
      "Verity",
      "Neuron",
      "48 hours",
      "digital_guide.pdf",
      "moonleaf.pdf",
    ])
      expect(report).toContain(text);
  }
});

test("manual tool overrides combined auto on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  await page.getByLabel("Question", { exact: true }).fill(question);
  await page.getByRole("button", { name: /Intelligence tool/ }).click();
  await page.getByRole("menuitemradio", { name: /Verity/ }).click();
  const request = page.waitForRequest("**/api/analyze");
  await page.getByTitle("Send").click();
  expect((await request).postDataJSON()).toEqual({ mode: "verity", question });
  await expect(page.locator(".findings")).toHaveCount(1);
});
