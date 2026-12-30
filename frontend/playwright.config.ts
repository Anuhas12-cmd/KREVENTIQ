import { defineConfig } from "@playwright/test";
export default defineConfig({
  use: {
    baseURL: "http://127.0.0.1:5173",
    channel: process.env.BROWSER_CHANNEL || "chrome",
  },
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:5173",
    reuseExistingServer: true,
  },
  timeout: 120000,
  expect: { timeout: 60000 },
  workers: 1,
});
