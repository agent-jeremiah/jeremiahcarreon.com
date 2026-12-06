import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import astro from "eslint-plugin-astro";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    "**/dist/",
    "**/.astro/",
    // Working files that wrangler leaves while it serves the site.
    "**/.wrangler/",
    "docs/design/mocks/",
    // What the MCP server's build makes from the site's own code, which is
    // linted where it is written.
    "mcp/src/generated/*.js",
  ]),

  js.configs.recommended,

  // TypeScript files get the strict rules that read types. One of them
  // catches a promise nobody awaited, which is how a write gets lost.
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // Astro files get the plugin's own rules. `astro check` reads their types.
  astro.configs.recommended,
);
