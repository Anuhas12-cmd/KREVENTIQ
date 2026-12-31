import { test, expect } from "@playwright/test";
import { parseSuite, serializeSuite } from "../src/lib/retrievalSuite";

test("document test suites round trip all supported file extensions", () => {
  for (const ext of ["txt", "md", "markdown", "docx", "PDF"]) {
    const t = { question: "Study rooms?", source: "library." + ext };
    expect(parseSuite(serializeSuite([t]))).toEqual([t]);
  }
});

test("upload, inspect and download a Markdown original without a PDF preview", async ({
  page,
  request,
}) => {
  const name = "test-" + crypto.randomUUID() + ".md";
  const text = "# Equipment\nAdapter KRV-7412 is green.";
  await page.goto("/");
  await page.getByRole("button", { name: /Documents/ }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByText("Upload document", { exact: true }).click();
  const response = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" && r.url().endsWith("/api/documents"),
  );
  await (
    await chooser
  ).setFiles({ name, mimeType: "text/markdown", buffer: Buffer.from(text) });
  expect((await response).status()).toBe(201);
  try {
    await page.getByRole("button", { name: new RegExp(name) }).click();
    await page.locator(".result").filter({ hasText: "KRV-7412" }).click();
    const evidence = page.getByRole("dialog", { name: "Source evidence" });
    await expect(evidence).toContainText("Adapter KRV-7412");
    const dl = page.waitForEvent("download");
    await evidence.getByText("Download original").click();
    const file = await dl;
    expect(file.suggestedFilename()).toBe(name);
    let original = "";
    for await (const chunk of await file.createReadStream()) original += chunk;
    expect(original).toBe(text);
    await expect(evidence.getByText("Preview PDF")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "New chat" }).click();
    await page.getByRole("button", { name: /Choose sources/ }).click();
    await page.getByRole("button", { name: new RegExp(name) }).click();
    await page.getByRole("button", { name: "Apply sources" }).click();
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.getByLabel("Question", { exact: true }).fill("KRV-7412");
    await page.getByTitle("Send", { exact: true }).click();
    await expect(page.locator(".reply .result").first()).toContainText(
      "Adapter KRV-7412",
    );
  } finally {
    expect(
      (
        await request.delete("http://127.0.0.1:8000/api/documents/" + name)
      ).status(),
    ).toBe(204);
  }
});
