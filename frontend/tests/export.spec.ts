import { pathToFileURL } from "node:url";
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

test("visual report works offline with all three tools, saved excerpts and safe text", async ({
  page,
  request,
  context,
}, info) => {
  const { results } = await (
    await request.post("http://127.0.0.1:8000/api/evaluate/tools")
  ).json();
  const htmlText =
    '<img src="https://invalid.example/image"> <script>bad()</script>';
  const citation = {
    source: "sample & notes.pdf",
    page: 2,
    number: 1,
    text: htmlText,
  };
  const turns = [
    {
      mode: "chat",
      question: "What are the borrowing policies?",
      sources: [citation.source],
      answer: {
        status: "answered",
        answer: "Answer [1]",
        citations: [{ id: 1, ...citation }],
      },
    },
    ...[0, 4, 7].map((i) => ({
      question: results[i].question,
      analysis: results[i].answer,
      mode: results[i].mode,
      filters: { as_of: results[i].as_of },
    })),
    { mode: "search", question: htmlText, results: [citation] },
  ];
  await page.setViewportSize({ width: 320, height: 740 });
  await page.addInitScript(
    (turns) =>
      localStorage.setItem(
        "kreventiq.history.v1",
        JSON.stringify([{ id: "report", turns, sources: ["different.pdf"] }]),
      ),
    turns,
  );
  await page.goto("/");
  await page.getByTitle("Open sidebar").click();
  await page.getByRole("button", { name: turns[0].question }).click();
  expect(
    await page
      .locator(".top")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  const md = page.waitForEvent("download");
  await page.getByTitle("Download research report").click();
  let markdown = "";
  for await (const chunk of await (await md).createReadStream())
    markdown += chunk;
  expect(markdown).toContain("Source scope: sample & notes.pdf");
  expect(markdown).not.toContain("different.pdf");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download visual report" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("kreventiq-report.html");
  const path = info.outputPath("report.html");
  await file.saveAs(path);
  const report = await context.newPage();
  await context.setOffline(true);
  await report.goto(pathToFileURL(path).href);
  await expect(report.locator("script,img,iframe")).toHaveCount(0);
  await expect(
    report.locator("blockquote").filter({ hasText: htmlText }),
  ).toHaveCount(1);
  await expect(report.locator(".verity .track")).toHaveCount(2);
  await expect(report.locator(".chronos .selected")).toContainText("4 books");
  await expect(
    report.locator(".chronos").getByText("As of 2024-12-31"),
  ).toContainText("2024-12-31");
  await expect(report.locator(".neuron section")).toHaveCount(4);
  await expect(report.locator(".neuron section").last()).toContainText(
    "48 hours",
  );
  expect(
    await report
      .locator("a")
      .evaluateAll((links) =>
        links.every(
          (link) =>
            link.getAttribute("href")?.startsWith("#") &&
            document.getElementById(link.getAttribute("href")!.slice(1)),
        ),
      ),
  ).toBe(true);
  await report.locator(".chat a").first().click();
  await expect(report.locator(":target")).toContainText(htmlText);
  expect(
    await report.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await report.setViewportSize({ width: 960, height: 900 });
  await report.evaluate(() => scrollTo(0, 0));
  await report.screenshot({ path: info.outputPath("preview.png") });
  await report.emulateMedia({ media: "print" });
  await expect(report.locator("article a[href='#top']").first()).toBeHidden();
  expect((await report.pdf({ format: "A4" })).length).toBeGreaterThan(1000);
});
