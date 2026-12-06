import type { APIRoute } from "astro";
import { buildItems } from "../data/build-items";
import { isOn } from "../switches";

// Every page file in this folder, found at build time. A new page joins
// the sitemap without anyone having to remember to add it.
const pageFiles = Object.keys(import.meta.glob("./**/*.astro"));

// Some pages are not places to send anyone: the page for addresses that
// don't exist, and the pages the link preview pictures are photos of.
// The old address of the demo stays for old links, and is not listed:
// /job/prior-authorization is the same page.
const LEFT_OUT = new Set<string>([
  "/404",
  "/link-preview",
  "/link-preview/[id]",
  "/demo/prior-authorization",
  // The drawings /create fetches for a job's kit.
  "/create/kit/[id]",
]);

function toPath(file: string): string {
  const path = file.replace(/^\./, "").replace(/\.astro$/, "");
  return path.endsWith("/index") ? path.slice(0, -"index".length) : path;
}

export const GET: APIRoute = ({ site }) => {
  if (!site) throw new Error("Set `site` in astro.config.mjs.");
  // A page made from one file for many addresses, such as /job/[id], is
  // listed once for each of its addresses.
  const jobs = buildItems.map((item) => `/job/${item.id}`);
  const urls = pageFiles
    .map(toPath)
    .flatMap((path) => (path === "/job/[id]" ? jobs : [path]))
    // The blueprints page is built only while its switch is on.
    .flatMap((path) =>
      path === "/[blueprints]"
        ? isOn("blueprintsPage")
          ? ["/blueprints"]
          : []
        : [path],
    )
    // So is /create.
    .flatMap((path) =>
      path === "/[create]" ? (isOn("createPage") ? ["/create"] : []) : [path],
    )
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
