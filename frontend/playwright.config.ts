import { defineConfig, devices } from "@playwright/test";

/** Specs that must not run beside the screens: HTTP-only ones and those that flip shared switches. */
const API_SPECS = /\.(api|serial)\.spec\.ts$/;

const isLocalTls = /^https:\/\/localhost(:\d+)?\/?$/.test(process.env.E2E_BASE_URL ?? "");

/** Runs against the Compose stack, which serves the built frontend on :8080. */
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/warmup.ts",
  fullyParallel: true,
  forbidOnly: true,
  // The whole Compose stack shares one laptop with four browsers; 5 s is too tight under that load.
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  // `make prod-e2e` runs against https://localhost, whose certificate comes from the edge's local CA.
  // The suite reads the German texts; english.spec.ts switches to English itself.
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:8080", ignoreHTTPSErrors: isLocalTls, locale: "de-DE" },
  projects: [
    {
      name: "phone-390",
      testIgnore: API_SPECS,
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, hasTouch: true },
    },
    {
      name: "tablet-768",
      testIgnore: API_SPECS,
      use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 1024 } },
    },
    {
      name: "desktop-1440",
      testIgnore: API_SPECS,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    // HTTP-level tests run once, after the screens and one file after the other:
    // they flip the chaos switches, which every search in flight would feel.
    // One user alone on the stack: the latency target is not a load test (that is ops/k6).
    {
      name: "timing",
      testMatch: /timing\.serial\.spec\.ts$/,
      fullyParallel: false,
      dependencies: ["phone-390", "tablet-768", "desktop-1440"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, hasTouch: true },
    },
    {
      name: "chaos-ui",
      testMatch: /chaos\.serial\.spec\.ts$/,
      fullyParallel: false,
      dependencies: ["timing"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, hasTouch: true },
    },
    {
      name: "api",
      testMatch: /(search|headers)\.api\.spec\.ts$/,
      fullyParallel: false,
      dependencies: ["chaos-ui"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "api-bind",
      testMatch: /(bind|advisory)\.api\.spec\.ts$/,
      fullyParallel: false,
      dependencies: ["api"],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
