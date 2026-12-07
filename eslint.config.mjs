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
    // The two proofs from direction 33. Each has its own tools. The page's
    // only script file is a copy of Alpine, kept as it came.
    "web/",
    "proof/",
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
