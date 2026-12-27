import { defineConfig, devices } from "@playwright/test";
import { CAMERA } from "./e2e/camera";

const phone = devices["Pixel 7"];
const CONNECTED = ["connected.spec.ts", "online.spec.ts", "family.spec.ts"];

/** Drives the exported browser demo. Run `pnpm build` and `pnpm build:connected` first. */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://127.0.0.1:4173", trace: "off", timezoneId: "Asia/Kolkata", locale: "en-IN" },
  projects: [
    { name: "phone", testIgnore: CONNECTED, use: { ...phone } },
    {
      // The same app built with a service address. A phone app isn't bound by a browser's
      // same-origin rule, so it is off here and only here.
      name: "connected", testMatch: CONNECTED,
      use: { ...phone, baseURL: "http://127.0.0.1:4190", channel: "chromium", launchOptions: { args: ["--disable-web-security", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${CAMERA}`] } },
    },
  ],
  webServer: [
    { command: "node e2e/serve.mjs", url: "http://127.0.0.1:4173", reuseExistingServer: !process.env.CI },
    { command: "node e2e/serve.mjs dist-connected 4190", url: "http://127.0.0.1:4190", reuseExistingServer: !process.env.CI },
    { command: "tsx e2e/service.mts", url: "http://127.0.0.1:4193/code", reuseExistingServer: !process.env.CI, timeout: 60_000, gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 } },
  ],
});
