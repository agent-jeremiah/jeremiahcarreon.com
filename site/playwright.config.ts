import { defineConfig } from "@playwright/test";

// The tests run against the built site, served the way a visitor gets it.
// Run `pnpm run build` and then `pnpm run print` first. The print adds the
// link preview picture, and the tests for it fail without it.
//
// The server is wrangler, Cloudflare's own tool. It serves the built files
// with the runtime Cloudflare uses and the settings in wrangler.jsonc. It
// runs on this machine and needs no Cloudflare login.
export default defineConfig({
  // The shared browser tests are in tests/. Each job drawn from the kit
  // keeps its own in its folder, src/jobs/<id>/<id>.spec.ts.
  testDir: ".",
  testMatch: ["tests/**/*.spec.ts", "src/jobs/*/*.spec.ts"],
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
    command: "pnpm exec wrangler dev --ip 127.0.0.1 --port 4321",
    url: "http://127.0.0.1:4321",
    reuseExistingServer: false,
    env: {
      // Wrangler sends Cloudflare nothing about how it is used.
      WRANGLER_SEND_METRICS: "false",
      // Wrangler adds addresses of its own for people who build Workers.
      // Cloudflare does not serve them, so they are switched off.
      X_LOCAL_EXPLORER: "false",
      X_LOCAL_OBSERVABILITY: "false",
    },
  },
});
