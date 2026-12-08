import type { APIRoute } from "astro";
import { resume } from "../data/resume";
import { timeline } from "../data/timeline";
import { feedXml } from "../lib/timeline";

// One feed of the posts, newest first, written by hand the way the
// sitemap is, so it needs no package.
export const GET: APIRoute = async ({ site }) => {
  if (!site) throw new Error("Set `site` in astro.config.mjs.");
  const xml = feedXml({
    site,
    title: resume.name,
    description: resume.label,
    events: await timeline(),
  });
  return new Response(xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
};
