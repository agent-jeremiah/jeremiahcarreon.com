// The tests run in Node. Cloudflare's runtime module is swapped for a
// stand-in that keeps ctx and env, as the real one does.

import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "cloudflare:workers": fileURLToPath(
        new URL("./test-fixtures/cloudflare-workers.ts", import.meta.url),
      ),
    },
  },
});
