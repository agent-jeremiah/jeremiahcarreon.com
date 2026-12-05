# 21. The tests serve the site with Cloudflare's own runtime

Status: accepted with pull request 40.

## Context

The browser tests served the built site with Astro's preview server. That server is a stand-in. It sends none of the headers in the `_headers` file, so the tests sent them themselves. It also has its own rules for which address gives which file.

Cloudflare publishes the runtime it serves static files with. Its tool, wrangler, runs that runtime on any machine, with no Cloudflare login.

## Decision

- The browser tests serve the built site with wrangler, by the settings in `site/wrangler.jsonc`. The deploy will read the same file.
- The settings say: static files only, no Worker script, no slash at the end of an address, the 404 page for a missing file, the bare domain, and no second address.
- Wrangler is pinned to a version that had been out for two weeks. A deploy tool will hold a token one day.
- No package may run a script of its own when it is installed. Two packages that come with wrangler ask to, and the workspace file refuses both.
- Wrangler sends Cloudflare nothing about how it is used. The extra addresses it adds for people who build Workers are switched off.

## What follows

- The tests show what Cloudflare's runtime does with this site. Every header in `_headers` comes with every page, with every other file, and with the 404 page. Each text file is sent as UTF-8.
- The first run found two tests that had passed only because the old server sent no policy. They counted a picture's pixels on a page of the site, and the real policy forbids that. They now use an empty page. The site did not change.
- The runtime on one machine is the same program, but it is not Cloudflare's network. What Cloudflare adds or changes in front of it is not tested here. The zone settings pin that, and the checks after a deploy look at the live site.
- When wrangler starts, it asks Cloudflare for one small file that describes where a visitor is. It keeps a copy next to the installed packages, and it runs without the file if Cloudflare can't be reached.
- Wrangler and what it brings are a large addition to the installed packages. They are tools for tests and for the deploy. None of it is sent to a visitor.
