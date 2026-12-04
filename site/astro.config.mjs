import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://jeremiahcarreon.com",
  build: {
    // A page is written as short.html and served at /short, with no slash
    // at the end. That matches the addresses in the brief, such as /resume.
    format: "file",
    // Styles go in files, never inline in the page. The Content Security
    // Policy can then allow styles from this site and nothing else.
    inlineStylesheets: "never",
  },
});
