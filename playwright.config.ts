import { defineConfig, devices } from "@playwright/test";

/** Started by scripts/e2e.ts, which prepares the database and the server first. */
export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  fullyParallel: false,
  workers: 3,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3101",
    // The installed Chrome, so no separate browser download is needed. Set E2E_BROWSER=msedge to use Edge.
    channel: process.env.E2E_BROWSER || "chrome",
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "desktop",
      testIgnore: /(auth\.setup|mobile\.spec)\.ts/,
      use: { ...devices["Desktop Chrome"], channel: process.env.E2E_BROWSER || "chrome", viewport: { width: 1440, height: 900 }, storageState: ".data/e2e/owner.json" },
      dependencies: ["setup"],
    },
    {
      name: "phone",
      testMatch: /(pages|mobile|client-form|board)\.spec\.ts/,
      use: { ...devices["Pixel 7"], channel: process.env.E2E_BROWSER || "chrome", storageState: ".data/e2e/owner.json" },
      dependencies: ["setup"],
    },
  ],
});
