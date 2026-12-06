import type { APIRoute } from "astro";
import { faviconSvg } from "../lib/robot-face";
import { isOn } from "../switches";

// The icon in the browser tab: the robot's head, behind the robotFace
// switch. Built once, as a static file. No code runs when it is served.
export const GET: APIRoute = () =>
  new Response(faviconSvg(isOn("robotFace")), {
    headers: { "Content-Type": "image/svg+xml" },
  });
