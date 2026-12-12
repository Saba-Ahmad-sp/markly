import { defineConfig, devices } from "@playwright/test";

const PORT = 4319;

/**
 * End-to-end tests run against local data mode with deterministic fake previews
 * (no internet, no Supabase). Five device projects cover PLAN.md §9a.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  // One worker: local data mode is a single JSON file meant for one user on one PC.
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "iphone-15", use: { ...devices["iPhone 15"], defaultBrowserType: "chromium", browserName: "chromium" } },
    { name: "pixel-7", use: { ...devices["Pixel 7"] } },
    { name: "ipad", use: { ...devices["iPad (gen 7)"], defaultBrowserType: "chromium", browserName: "chromium" } },
    { name: "laptop", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 768 } } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1920, height: 1080 } } },
  ],
  webServer: {
    command: `node e2e/start-server.mjs ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
