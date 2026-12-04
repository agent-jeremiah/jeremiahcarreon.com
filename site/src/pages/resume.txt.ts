import type { APIRoute } from "astro";
import { resume } from "../data/resume";
import { renderResumeText } from "../lib/resume-text";

// Built once, as a static file. No code runs when it is served.
export const GET: APIRoute = () =>
  new Response(renderResumeText(resume), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
