import { defineConfig, devices } from "@playwright/test";

/** Drives the exported browser demo. Run `pnpm build` first. */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://127.0.0.1:4173", trace: "off", timezoneId: "Asia/Kolkata", locale: "en-IN" },
  projects: [{ name: "phone", use: { ...devices["Pixel 7"] } }],
  webServer: { command: "node e2e/serve.mjs", url: "http://127.0.0.1:4173", reuseExistingServer: !process.env.CI },
});
