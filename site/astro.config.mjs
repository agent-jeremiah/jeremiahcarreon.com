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
  markdown: {
    // Prism marks code with classes, and global.css colors them. Shiki,
    // the default, colors code with style attributes, which the Content
    // Security Policy blocks. Prism comes with Astro. The PM approved
    // this on 8 December 2026.
    syntaxHighlight: "prism",
  },
  vite: {
    build: {
      // A script goes in a file too, however small. The policy allows
      // scripts from this site's own files, and nothing inline.
      assetsInlineLimit: 0,
    },
  },
});
