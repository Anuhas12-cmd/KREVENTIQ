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
  const queue = page.getByRole("region", { name: "Review queue" });
  await expect(queue.getByText("Pending 1")).toBeVisible();
  await queue.getByRole("button", { name: /Turn 1/ }).click();
  await expect(page.locator("article").first()).toBeFocused();
  await expect(review.first()).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Insights" }).click();
  await queue.getByText("Mark reviewed").click();
  await expect(queue.getByText("Pending 0")).toBeVisible();
  await expect(page.locator(".feedback-summary")).toContainText(
    "Needs review 1",
  );
  await page.reload();
  await page.getByRole("button", { name: "Insights" }).click();
  await queue.getByText("Reviewed 1").click();
  await queue.getByText("Reopen").click();
  await queue.getByText("Pending 1").click();
  await queue.getByText("Mark reviewed").click();
  await queue.getByText("Reviewed 1").click();
  await queue.getByRole("button", { name: /Turn 1/ }).click();
  await useful.first().click();
  await expect(useful.first()).toHaveAttribute("aria-pressed", "true");
  await review.first().click();
  await expect(review.first()).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Insights" }).click();
  await expect(queue.getByText("Pending 1")).toBeVisible();
});

test("mobile queue searches local evidence and skips missing history", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const id = "83a09713-4275-4998-b3d8-b1ed776ed676";
  await page.addInitScript((id) => {
    localStorage.setItem(
      "kreventiq.history.v1",
      JSON.stringify([
        {
          id,
          turns: Array.from({ length: 7 }, (_, i) => ({
            question: "Question " + i,
            mode: "chat",
            answer: {
              answer: "Excerpt " + i,
              status: "answered",
              citations:
                i === 1
                  ? [
                      {
                        source: "long".repeat(50) + ".pdf",
                        id: 1,
                        page: 1,
                        number: 1,
                        text: "test",
                      },
                    ]
                  : [],
            },
          })),
        },
      ]),
    );
  }, id);
  await page.route("**/api/feedback", (route) =>
    route.fulfill({
      json: Object.fromEntries(
        Array.from({ length: 8 }, (_, i) => [id + ":" + i, "review"]),
      ),
    }),
  );
  await page.goto("/");
  await page.getByTitle("Open sidebar").click();
  await page.getByRole("button", { name: "Insights" }).click();
  const queue = page.getByRole("region", { name: "Review queue" });
  await expect(queue.getByText("Pending 7")).toBeVisible();
  await expect(queue.locator(".review-link")).toHaveCount(5);
  await queue.getByText("Show more").click();
  await expect(queue.locator(".review-link")).toHaveCount(7);
  const search = queue.getByRole("searchbox");
  await search.fill("unknown");
  await expect(queue.getByText("No matching answers.")).toBeVisible();
  await search.fill("PDF");
  await expect(queue.locator(".review-link")).toHaveCount(1);
  expect(await queue.evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(
    true,
  );
  await search.fill("excerpt 1");
  await queue.getByText("Question 1", { exact: true }).click();
  await expect(page.locator("article").nth(1)).toBeFocused();
  await expect(page.locator("article").nth(1)).toBeInViewport();
});
