import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://jeremiahcarreon.com",
  build: {
    // Styles go in files, never inline in the page. The Content Security
    // Policy can then allow styles from this site and nothing else.
    inlineStylesheets: "never",
  },
});
