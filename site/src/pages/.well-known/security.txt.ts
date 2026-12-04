import type { APIRoute } from "astro";
import { profile } from "../../data/profile";

// The format is RFC 9116. It asks for an expiry date less than a year
// away, so the date is set at build time: 364 days from the build.
const VALID_FOR_DAYS = 364;

export const GET: APIRoute = ({ site }) => {
  if (!site) throw new Error("Set `site` in astro.config.mjs.");
  const expires = new Date(Date.now() + VALID_FOR_DAYS * 86_400_000);
  const text = [
    `Contact: mailto:${profile.email}`,
    `Expires: ${expires.toISOString().replace(/\.\d{3}Z$/, "Z")}`,
    "Preferred-Languages: en",
    `Canonical: ${new URL("/.well-known/security.txt", site).href}`,
    "",
  ].join("\n");
  return new Response(text, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
