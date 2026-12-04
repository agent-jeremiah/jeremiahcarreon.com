import type { APIRoute } from "astro";
import { profile } from "../data/profile";
import { renderCard } from "../lib/card";

// Built once, as a static file. No code runs when it is served.
export const GET: APIRoute = () =>
  new Response(renderCard(profile), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
