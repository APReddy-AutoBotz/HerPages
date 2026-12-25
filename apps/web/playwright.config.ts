import { defineConfig, devices } from "@playwright/test";

/** A real browser against the built website, the real API and a throwaway database. */
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { actionTimeout: 5_000, baseURL: "http://127.0.0.1:4180", trace: "retain-on-failure" },
  projects: [
    { name: "computer", use: { ...devices["Desktop Chrome"], ...(process.env.CHROMIUM ? { launchOptions: { executablePath: process.env.CHROMIUM } } : {}) } },
  ],
  webServer: [
    { command: "tsx e2e/stack.ts", url: "http://127.0.0.1:4180", reuseExistingServer: !process.env.CI, timeout: 60_000, gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 } },
    // The same build before anything is connected to it.
    { command: "next start -p 4184 -H 127.0.0.1", url: "http://127.0.0.1:4184", reuseExistingServer: !process.env.CI },
  ],
});
