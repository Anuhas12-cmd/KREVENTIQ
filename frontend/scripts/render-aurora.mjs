// Run with the Vite dev server open and FFmpeg on PATH.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFile } from "node:fs/promises";

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
});
try {
  const page = await browser.newPage();
  await page.route("**/render.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<canvas width="1280" height="720"></canvas>',
    }),
  );
  await page.goto("http://127.0.0.1:5173/render.html");
  const { fps, frames } = await page.evaluate(async () => {
    // Load the same renderer and defaults used in the editable composition.
    await import("/@vite/client");
    const { default: RefreshRuntime } = await import("/@react-refresh");
    RefreshRuntime.injectIntoGlobalHook(window);
    window.$RefreshReg$ = () => {};
    window.$RefreshSig$ = () => (type) => type;
    const { drawFrame, meta } =
      await import("/src/components/ui/aurora-silk.tsx");
    const { defaults } =
      await import("/src/components/ui/aurora-silk.schema.ts");
    const canvas = document.querySelector("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const frames = meta.timing.duration.default;
    window.renderFrame = (i) => {
      drawFrame(ctx, defaults, i, frames);
      return canvas.toDataURL("image/png").split(",")[1];
    };
    return { fps: meta.timing.fps, frames };
  });
  const encoder = spawn(
    process.env.FFMPEG || "ffmpeg",
    [
      "-v",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      String(fps),
      "-i",
      "pipe:0",
      "-an",
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      "libx264",
      "-crf",
      "16",
      "-movflags",
      "+faststart",
      "public/aurora.mp4",
    ],
    { stdio: ["pipe", "ignore", "inherit"] },
  );
  await once(encoder, "spawn");
  const done = once(encoder, "close");
  try {
    for (let i = 0; i < frames; i++) {
      const data = Buffer.from(
        await page.evaluate((frame) => window.renderFrame(frame), i),
        "base64",
      );
      if (i === 0)
        await writeFile(
          "public/aurora.webp",
          Buffer.from(
            await page.evaluate(
              () =>
                document
                  .querySelector("canvas")
                  .toDataURL("image/webp", 0.9)
                  .split(",")[1],
            ),
            "base64",
          ),
        );
      if (!encoder.stdin.write(data)) await once(encoder.stdin, "drain");
    }
  } finally {
    encoder.stdin.end();
  }
  if ((await done)[0] !== 0) throw Error("Encoding failed");
} finally {
  await browser.close();
}
