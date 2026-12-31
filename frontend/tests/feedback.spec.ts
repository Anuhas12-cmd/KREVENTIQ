import { test, expect } from "@playwright/test";

test("ratings survive reloads and distinguish repeated questions", async ({
  page,
}) => {
  const ratings: Record<string, string> = {};
  let rejectFirst = true;
  await page.route("**/api/feedback", (route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: ratings });
    if (rejectFirst) {
      rejectFirst = false;
      return route.fulfill({ status: 503 });
    }
    const { answer_id, rating } = request.postDataJSON();
    ratings[answer_id] = rating;
    return route.fulfill({ status: 204 });
  });
  await page.route("**/api/metrics", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const values = Object.values(ratings);
    data.feedback = {
      useful: values.filter((v) => v === "useful").length,
      review: values.filter((v) => v === "review").length,
      total: values.length,
    };
    await route.fulfill({ json: data });
  });
  await page.goto("/");
  const question = "What are the library hours?";
  const useful = page.getByTitle("Mark answer useful");
  const review = page.getByTitle("Mark answer for review");
  await page.locator("textarea").fill(question);
  await page.getByTitle("Send").click();
  await useful.click();
  await expect(page.getByText("Rating not saved. Try again.")).toBeVisible();
  await useful.click();
  await expect(useful).toBeDisabled();
  await review.click();
  await expect(review).toHaveAttribute("aria-pressed", "true");
  await page.locator("textarea").fill(question);
  await page.getByTitle("Send").click();
  await useful.nth(1).click();
  await expect(useful.nth(1)).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await page.getByRole("button", { name: question }).click();
  await expect(review.first()).toHaveAttribute("aria-pressed", "true");
  await expect(useful.nth(1)).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Insights" }).click();
  await expect(page.locator(".feedback-summary")).toContainText("Useful 1");
  await expect(page.locator(".feedback-summary")).toContainText(
    "Needs review 1",
  );
});
