import type { APIRoute } from "astro";
import { profile } from "../data/profile";
import { renderCard } from "../lib/card";

// The resume in the two formats a terminal can show. The page at /resume
// is for a browser, so the card leaves it out.
const DOCUMENTS = ["/resume.txt", "/resume.json"];

// Built once, as a static file. No code runs when it is served.
export const GET: APIRoute = ({ site }) => {
  if (!site) throw new Error("Set `site` in astro.config.mjs.");
  const documents = DOCUMENTS.map((path) => new URL(path, site).href);
  return new Response(renderCard({ ...profile, documents }), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
