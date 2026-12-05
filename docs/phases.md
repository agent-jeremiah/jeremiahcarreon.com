# Phases

Status: set in Phase 0. Each phase ends with a stop. Nothing in a later phase starts until the one before it is approved.

If a phase runs long, scope gets cut and quality doesn't. Unfinished work stays behind a flag and off the live site.

## What "done" means in every phase

- Tests were written first and pass.
- Checked at 375, 768, and 1440 pixels wide.
- Inside the speed, accessibility, and security budgets.
- Deployed, and checked again on the live URL.
- A review with fresh context was run against the brief and the truth rules.
- A manual keyboard pass was done on every new page.
- `docs/walkthrough/phase-N.md` is written, with the ten questions a skeptical engineer is most likely to ask.
- I can explain it.

## Phase 0. Plan

In:

- Questions and answers.
- The design plan, two mocks, and a pick. The pick is direction A, the label.
- The architecture note, the URL grammar, the `service` defaults, and this page.
- The check of the machine, the accounts, and the domain's DNS.
- The agent's machine, built and tested. The record is in [agent-machine.md](agent-machine.md).
- `docs/BRIEF.md`, a public version of the goals and decisions.

Out: any site code.

## Phase 1. Live

The smallest site worth putting my name on.

In:

- Repo setup: my first commit, the rules on `main`, the agent's fork, and CI.
- The domain's DNS moved to Cloudflare. DNS records, zone settings, and mail forwarding kept in code.
- Home in the label design: name, roles, summary, resume and email links, the build receipt, and the sign-off. The run slot holds `curl https://jeremiahcarreon.com`.
- The short version for recruiters.
- The skills list, with a row only where something can be inspected today.
- Resume in four formats from one data file: `/resume`, `/resume.pdf`, `/resume.txt`, `/resume.json`.
- The plain text card for curl.
- `/verify` with six checks, each command tested from a clean container: source, build, live files, identity, review, and security headers.
- `/proof.txt`, signed, plus the DNS record with the key fingerprint.
- `/how-this-was-built`, with a count of agent changes. A count of changes sent back waits for a public source.
- Link previews, structured data, a sitemap, `robots.txt`, `security.txt`, and a 404 page.
- Page view counts with no cookies, and a short privacy note.
- Budgets enforced in CI: Lighthouse, JavaScript and page weight, accessibility, headers, and no third-party requests.
- Decision records for the Phase 0 decisions.

Out: one-liners, the generator, the playground, labs, x-ray mode, `/log`, and the status page. The four claims in the summary are plain text until their labs ship.

Order inside the phase: home, resume, receipt, and link previews first, so the site can go live early. Then the proof pages.

## Phase 2a. First one-liner

In:

- The generator package, built as a registry. A new language or cloud is a template folder plus a manifest.
- `service` in TypeScript.
- The endpoint at `/new/service/<name>`, with the read-before-you-run page, `.sh`, and `.tar.gz`.
- Hostile-input tests on the parser and on the live endpoint.
- The CI matrix: every combination is generated, linted, tested, and built, with its container image. It runs on every change and once a week.
- The status page, one row per combination, with the last verified date and a link to the run.
- Home gets the real one-liner and the scaffold run, the one orchestrated motion on the site.
- The public list of what was started with each tool.
- The AWS module, behind a flag until the release rule is met.

Out: Laravel, Python, the playground, x-ray mode, `/log`.

Release rule. A language or cloud is published only after I've run it and can explain it. For a cloud, that means I've applied and destroyed the module in a real account. A tool is published only after I've started one real public repo with it.

## Labs 1 and 2

In:

- Lab 1, idempotent integrations. It runs the same idempotency code the `service` template ships.
- Lab 2, ledgers that never rewrite history.
- A real endpoint for each, so both can be driven with curl.
- State per visitor that expires in minutes, and a rate limit.
- The first two claims in the summary become links.

Out: labs 3 and 4.

## Phase 2b. More of the first one-liner

In:

- `service` in Laravel, then Python.
- The playground, with a test that its output matches the endpoint byte for byte.
- X-ray mode, on a button and the `x` key, with a way to turn the key off.
- `/log`, built from real CI data.

## Phase 3. Agent

In:

- The `agent` scaffold on LangGraph.
- Lab 4, AI that earns autonomy. It replays traces that CI recorded from the real scaffold, and says so on screen.
- The fourth claim becomes a link.

Out: any live model call on the site.

## Phase 4. The rest

In:

- Lab 3, permissions enforced by the platform. The third claim becomes a link.
- The `mcp` scaffold.
- `audit`.
- The GCP module, then the Azure module, each when its release rule is met.

## Phase 5. Later, only if asked

- Unlisted pages written for one reader each, kept out of the public repo.
- A read-only MCP server for the resume.
- PowerShell versions of the one-liners.

## Never

- A chatbot that answers as me.
- Skill bars, percentages, logo walls, testimonials, a blog, or a project gallery.
- Fake terminal typing, particle backgrounds, cursor effects, scroll hijacking, or parallax.
- Anything that needs a cookie banner.
