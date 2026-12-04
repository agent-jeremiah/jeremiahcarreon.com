import type { APIRoute } from "astro";

// Every page file in this folder, found at build time. A new page joins
// the sitemap without anyone having to remember to add it.
const pageFiles = Object.keys(import.meta.glob("./**/*.astro"));

// The page for addresses that don't exist is not a place to send anyone.
const LEFT_OUT = new Set(["/404"]);

function toPath(file: string): string {
  const path = file.replace(/^\./, "").replace(/\.astro$/, "");
  return path.endsWith("/index") ? path.slice(0, -"index".length) : path;
}

export const GET: APIRoute = ({ site }) => {
  if (!site) throw new Error("Set `site` in astro.config.mjs.");
  const urls = pageFiles
    .map(toPath)
    .filter((path) => !LEFT_OUT.has(path))
    .sort()
    .map((path) => new URL(path, site).href);
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((url) => `  <url><loc>${url}</loc></url>`),
    "</urlset>",
    "",
  ].join("\n");
  return new Response(xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
};
