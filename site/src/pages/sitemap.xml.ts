import type { APIRoute } from "astro";
import { buildItems } from "../data/build-items";
import { timeline } from "../data/timeline";
import { picture } from "../lib/link-preview";
import { isListed } from "../lib/timeline";

// Every page file in this folder, found at build time. A new page joins
// the sitemap without anyone having to remember to add it.
const pageFiles = Object.keys(import.meta.glob("./**/*.astro"));

// Two pages are not places to send anyone: the page for addresses that
// don't exist, and the page the link preview picture is a photo of.
// The old address of the demo stays for old links, and is not listed:
// /job/prior-authorization is the same page.
const LEFT_OUT = new Set<string>([
  "/404",
  picture.page,
  "/demo/prior-authorization",
]);

function toPath(file: string): string {
  const path = file.replace(/^\./, "").replace(/\.astro$/, "");
  return path.endsWith("/index") ? path.slice(0, -"index".length) : path;
}

export const GET: APIRoute = async ({ site }) => {
  if (!site) throw new Error("Set `site` in astro.config.mjs.");
  // A page made from one file for many addresses, such as /job/[id], is
  // listed once for each of its addresses. A post is listed when it has a
  // page and has its final yes: not a draft, not a marker, and not in
  // review.
  const jobs = buildItems.map((item) => `/job/${item.id}`);
  const posts = (await timeline()).flatMap((event) =>
    isListed(event) && event.page ? [event.page] : [],
  );
  const many: Record<string, string[]> = {
    "/job/[id]": jobs,
    "/posts/[slug]": posts,
  };
  const urls = pageFiles
    .map(toPath)
    .flatMap((path) => many[path] ?? [path])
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
