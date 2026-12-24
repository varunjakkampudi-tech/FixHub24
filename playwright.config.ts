import { defineConfig, devices } from "@playwright/test";


// Pre-build first (npm run test:playwright does): production dist/ + fixture dist-fixture/.
// Two servers: production build (fail-closed shell, axe) on 5173 and an
// explicit fixture/demo build (fictional data, demo-only specs) on 5174.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  // One retry in CI is diagnostic only (trace/screenshot on first retry):
  // a test that passes only on retry is flaky and must fail the run, not
  // silently go green. Fix the root cause instead of raising retries.
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: !!process.env.CI,
  workers: 1,
  reporter: [["list"], ["json", { outputFile: "test-results/playwright-results.json" }]],
  expect: {
    toHaveScreenshot: { animations: "disabled", caret: "hide", maxDiffPixelRatio: 0.01 },
  },
  use: {
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      testIgnore: [/demo-.*\.spec\.ts/, /locale-booking-continuity\.spec\.ts/],
      use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:5173" },
    },
    {
      name: "mobile-chromium",
      testIgnore: [/demo-.*\.spec\.ts/, /locale-booking-continuity\.spec\.ts/],
      use: { ...devices["Pixel 5"], baseURL: "http://127.0.0.1:5173" },
    },
    {
      name: "tablet-chromium",
      // Visual coverage plus document-semantics checks at tablet width;
      // other specs keep their desktop/mobile project coverage only.
      testMatch: [/visual-.*\.spec\.ts/, /accessibility-semantics\.spec\.ts/],
      use: { ...devices["Desktop Chrome"], viewport: { width: 834, height: 1112 }, baseURL: "http://127.0.0.1:5173" },
    },
    {
      name: "demo-fixture",
      // accessibility-keyboard also runs here: its demo-booking/persona
      // tests gate on project name, production tests skip on this project.
      testMatch: [
        /demo-.*\.spec\.ts/,
        /locale-booking-continuity\.spec\.ts/,
        /accessibility-keyboard\.spec\.ts/,
      ],
      use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:5174" },
    },
  ],
  webServer: [
    {
      command: "npx vite preview --port 5173 --host 127.0.0.1",
      url: "http://127.0.0.1:5173",
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
    {
      command: "npx vite preview --mode fixture --outDir dist-fixture --port 5174 --host 127.0.0.1",
      url: "http://127.0.0.1:5174",
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
  ],
});
