import { defineConfig } from "@playwright/test";

// The tests run against the built site, served the way a visitor gets it.
// Run `pnpm run build` and then `pnpm run print` first. The print adds the
// link preview picture, and the tests for it fail without it.
export default defineConfig({
  testDir: "tests",
  outputDir: "test-results",
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4321",
    browserName: "chromium",
  },
  webServer: {
    // --ignore-lock keeps the server in this process. Without it, Astro
    // starts the server in the background when an AI agent runs the
    // command, and Playwright then thinks the server has quit.
    command:
      "pnpm exec astro preview --ignore-lock --host 127.0.0.1 --port 4321",
    url: "http://127.0.0.1:4321",
    reuseExistingServer: false,
  },
});
