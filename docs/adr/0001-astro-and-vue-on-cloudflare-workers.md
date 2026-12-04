# 1. Astro and Vue on Cloudflare Workers

Status: accepted in Phase 0.

## Context

The site has a speed budget that fails the build. The home page may ship at most 30 KB of compressed JavaScript before a visitor does anything. The site also needs a few endpoints: the one-liners, the labs, and a page counter.

I have to be able to explain every file. Nothing should need looking after while my applications are out.

## Decision

- Astro with strict TypeScript builds the pages. It ships almost no JavaScript by default.
- Vue 3 handles the interactive parts, loaded only where a page uses it. I know Vue well.
- Cloudflare Workers with static assets hosts the pages and runs the endpoints. That is one platform for both, on the free plan.
- GitHub Actions builds and deploys. After the first deploy, nothing ships from my laptop.
- There is no database. A lab that needs short-lived state uses the platform's own storage with an expiry.

## What follows

- Vue by itself would use most of the JavaScript budget. So the home page loads Vue only after a visitor clicks "Run it here".
- The free plan allows 100,000 Worker requests a day. Record 4 covers how the pages stay up when that runs out.
- Small behaviors are written in plain TypeScript, with no framework.

More detail is in [architecture.md](../architecture.md).
