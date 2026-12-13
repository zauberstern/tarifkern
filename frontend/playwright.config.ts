import { defineConfig, devices } from "@playwright/test";

const API_SPECS = /\.api\.spec\.ts$/;

/** Runs against the Compose stack, which serves the built frontend on :8080. */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: true,
  reporter: [["list"]],
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:8080" },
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
    {
      name: "api",
      testMatch: /search\.api\.spec\.ts$/,
      fullyParallel: false,
      dependencies: ["phone-390", "tablet-768", "desktop-1440"],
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
