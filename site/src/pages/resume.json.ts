import type { APIRoute } from "astro";
import { resumeSource } from "../data/resume";

// The data file itself, byte for byte. Built once, as a static file. No
// code runs when it is served.
export const GET: APIRoute = () =>
  new Response(resumeSource, {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
