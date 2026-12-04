# 12. A page's address has no slash at the end

Status: accepted with pull request 24.

## Context

The brief writes its addresses as `/resume`, `/verify`, and `/log`. Astro's default would serve those pages at `/resume/`, with a slash.

## Decision

Astro writes each page as one file, such as `short.html`. The host serves it at `/short`.

## What follows

- Cloudflare's docs say a file named `short.html` is served at `/short` by default, and that `/short/` and `/short.html` redirect there. That still needs a test on the live site.
- With this setting Astro names a page by its file, such as `/short.html`. So the page's canonical address is worked out from that name in the layout.
- The home page's address is unchanged.
- The sitemap lists the addresses without a slash.
