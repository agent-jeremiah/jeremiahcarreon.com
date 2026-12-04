import { defineConfig } from "vitest/config";

// Unit tests sit next to the code in src. The files in tests/ are browser
// tests, and Playwright runs those.
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
  },
});
