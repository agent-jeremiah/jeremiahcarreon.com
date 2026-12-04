// Prettier's defaults, plus the plugin that lets it read .astro files.
export default {
  plugins: ["prettier-plugin-astro"],
  overrides: [{ files: "*.astro", options: { parser: "astro" } }],
};
