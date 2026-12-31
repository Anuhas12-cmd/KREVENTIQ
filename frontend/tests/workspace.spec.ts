import { test, expect } from "@playwright/test";

test("native background plays without controls and respects reduced motion", async ({
  page,
}) => {
  await page.goto("/");
  const video = page.locator(".silk video");
  await expect(video).toBeVisible();
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(0.2);
  await expect(video).toHaveJSProperty("controls", false);
  await expect(page.getByTitle(/(Pause|Play) background/)).toHaveCount(0);
  await expect(page.getByText(/(Light|Dark) mode/)).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".silk img")).toBeVisible();
  await expect(video).toHaveCount(0);
});

test("live cited answer, original page and local history", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const previews = new Set<string>();
    new MutationObserver(() => {
      const text = document.querySelector(".live-reply p")?.textContent;
      if (text) {
        previews.add(text);
        document.body.dataset.previews = String(previews.size);
      }
    }).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  await page.getByText("Library hours", { exact: true }).click();
  await page.getByTitle("Send", { exact: true }).click();
  await expect(page.locator("article")).toContainText("9 AM");
  await page.getByRole("button", { name: /moonleaf.pdf · p. 1/ }).click();
  await expect(page.getByRole("dialog")).toContainText("weekdays");
  await page.getByText("Preview PDF").click();
  await expect(page.locator("iframe")).toHaveAttribute(
    "src",
    /moonleaf.pdf\/pdf#page=1$/,
  );
  await page.keyboard.press("Escape");
  await page.reload();
  await page.getByText("What are the library hours?", { exact: true }).click();
  await expect(page.locator("article")).toContainText("9 AM");
  await page.getByLabel("Question").fill("What are the parking fees?");
  await page.getByLabel("Question").press("Enter");
  await expect(page.getByText("Insufficient evidence")).toBeVisible();
  await page.route("**/api/documents/moonleaf.pdf/chunks", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.getByRole("button", { name: /moonleaf.pdf · p. 1/ }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "PDF links are unavailable",
  );
  await expect(page.getByText("Preview PDF")).toHaveCount(0);
});

test("mobile navigation, live search and library", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByText("Borrowing limits").click();
  await expect(page.locator("canvas, video")).toHaveCount(0);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByLabel("Question").press("Enter");
  await expect(page.locator(".result").first()).toContainText("5 books");
  await page.getByTitle("Open sidebar").click();
  await page.getByRole("button", { name: /Documents/ }).click();
  await page.getByRole("button", { name: /moonleaf.pdf/ }).click();
  await expect(page.locator(".result")).toHaveCount(3);
  expect(
    await page
      .locator("main")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await expect(page.getByTitle("Remove document")).toHaveCount(0);
});

test("offline retry and simulated document upload and removal", async ({
  page,
}) => {
  let online = false,
    uploaded = false;
  await page.route("**/api/documents**", async (route) => {
    if (!online) return route.abort();
    const file = {
      source: "test.pdf",
      indexed_pages: 1,
      chunks: 1,
      removable: true,
    };
    switch (route.request().method()) {
      case "POST":
        uploaded = true;
        return route.fulfill({ status: 201, json: file });
      case "DELETE":
        uploaded = false;
        return route.fulfill({ status: 204 });
      case "OPTIONS":
        return route.continue();
      default:
        return route.fulfill({ json: uploaded ? [file] : [] });
    }
  });
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("Cannot reach");
  online = true;
  await page.getByText("Reconnect").click();
  await page.getByRole("button", { name: /Documents/ }).click();
  await expect(
    page.getByText("Upload document", { exact: true }),
  ).toBeEnabled();
  await page.locator("input[type=file]").setInputFiles({
    name: "test.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-"),
  });
  await expect(page.getByTitle("Remove document")).toBeVisible();
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByTitle("Remove document").click();
  await expect(page.getByTitle("Remove document")).toHaveCount(0);
  expect(uploaded).toBe(false);
});

test("send, focus, reply and history keep a single question", async ({
  page,
}) => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/chat/stream", async (route) => {
    await waiting;
    await route.fulfill({
      body:
        JSON.stringify({
          type: "final",
          answer: {
            status: "answered",
            answer: "[1] The library opens at 9 AM.",
            citations: [
              {
                id: 1,
                source: "moonleaf.pdf",
                page: 1,
                number: 1,
                text: "Library hours",
              },
            ],
          },
        }) + "\n",
    });
  });
  await page.goto("/");
  const input = page.getByLabel("Question");
  await input.fill("When does the library open?");
  await input.press("Enter");
  const status = page.getByRole("status");
  await expect(status).toContainText("KREVENTIQ is focusing");
  await expect(input).toHaveValue("");
  const bubble = page.locator(".question");
  await expect(bubble).toHaveCSS("animation-name", "send-in");
  const first = await bubble.elementHandle();
  await expect(page.locator(".focus-orbit i")).toHaveCSS(
    "animation-name",
    "focus-pulse",
  );
  release();
  await expect(page.locator(".reply p")).toHaveCSS("animation-name", "rise-in");
  await expect(status).toHaveCount(0);
  expect(await first?.evaluate((el) => el.isConnected)).toBe(true);
  await expect(bubble).toHaveCount(1);
  await page.getByRole("button", { name: "New chat" }).click();
  await page
    .getByRole("button", { name: "When does the library open?" })
    .click();
  await expect(bubble).toHaveCSS("animation-name", "none");
  await expect(page.locator(".reply p")).toHaveCSS("animation-name", "none");
});

test("fast replies, reduced motion and retry", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/chat/stream", (route) =>
    route.fulfill({ status: 503, json: { detail: "Please retry" } }),
  );
  await page.goto("/");
  const input = page.getByLabel("Question");
  await input.fill("Check the opening time");
  await input.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Please retry");
  await expect(input).toHaveValue("Check the opening time");
  await page.route("**/api/chat/stream", (route) =>
    route.fulfill({
      body:
        JSON.stringify({
          type: "final",
          answer: { status: "answered", answer: "9 AM", citations: [] },
        }) + "\n",
    }),
  );
  await input.press("Enter");
  await expect(page.locator(".reply p")).toHaveText("9 AM");
  await expect(page.locator(".reply p")).toHaveCSS("animation-name", "none");
  await expect(page.locator(".question")).toHaveCSS("animation-name", "none");
});

test("stopping a stream restores input and leaves history empty", async ({
  page,
}) => {
  await page.goto("/");
  const input = page.getByLabel("Question");
  await input.fill(
    "Compare borrowing policies for physical books and e-books.",
  );
  await input.press("Enter");
  await expect(page.locator(".live-reply p")).toBeVisible();
  await page.getByTitle("Stop generating").click();
  await expect(input).toHaveValue(/Compare borrowing/);
  await expect(page.getByText("No conversations yet")).toBeVisible();
  await expect(page.locator(".live-reply")).toHaveCount(0);
});
test("incomplete streams cannot save drafts", async ({ page }) => {
  await page.route("**/api/chat/stream", (route) =>
    route.fulfill({
      body: JSON.stringify({ type: "word", text: "unfinished" }) + "\n",
    }),
  );
  await page.goto("/");
  const input = page.getByLabel("Question");
  await input.fill("test question");
  await input.press("Enter");
  await expect(page.getByRole("alert")).toContainText("ended early");
  await expect(input).toHaveValue("test question");
  await expect(page.getByText("No conversations yet")).toBeVisible();
});
