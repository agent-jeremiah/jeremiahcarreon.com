# Brief

This is what I asked for when I started jeremiahcarreon.com, and what got decided in planning. I wrote the original as instructions for the AI coding agent that builds the site with me. This page is the public version: the goals, the rules, and the decisions. The agent drafted it from my brief and my answers.

## Goal

A hiring manager opens the site and thinks two things within 30 seconds:

1. This person ships real software, ships it fast, and gets it right from the start.
2. He built this himself, and I can check that.

The site is not a gallery of past projects. It shows skills by letting the visitor run things: tools for their own terminal, small demos of engineering principles, and a build they can verify.

One idea organizes all of it. **Every claim on the site links to something the visitor can run or verify.** A claim that can't be backed that way goes on the resume page or gets cut.

The home page is built around my summary:

> I specialize in systems where mistakes cost real money. I build idempotent integrations, ledgers that never rewrite history, permissions enforced by the platform rather than the prompt, and AI that earns autonomy through measurement and human review.

## Who reads it

Every feature has to serve at least one of three people.

- **The recruiter.** Under a minute, often on a phone, not technical. Needs who I am, which roles fit, the resume PDF, and a way to reach me. Never needs a terminal.
- **The hiring manager.** Two to five minutes. Wants evidence of judgment and speed. Will try one or two demos.
- **The engineer the link gets forwarded to.** Ten minutes or more, and skeptical. Opens the repo, reads a script before running it, checks the claims, and looks for sloppiness.

## Truth rules

A site built to be verified can't contain anything false. These don't bend.

- No invented facts about me. Resume content comes only from my resume file.
- No fake numbers, testimonials, logos, or placeholder stats. A number is measured or it doesn't appear.
- Nothing from my employers or clients beyond what my resume says. All demo data is invented and generic.
- The site says plainly how it was built. I planned it, directed AI coding agents to write it, approved every change, and can explain every file. I review the tests in detail, because they define what correct means. For the rest, a second AI session reads each diff and gives me a summary before I approve. The site never claims or implies that I typed every line by hand, or that I read every line.
- A demo that uses recorded or scripted model output says so on screen. Nothing scripted is called live.
- Every command printed on the site runs in CI exactly as printed.

## What gets built

### Home

Visible without scrolling on a laptop: my name, my summary, one real one-liner with a "Run it here" button, and links to the resume and to email me.

- Each of the four claims in my summary becomes a link to the lab that demonstrates it, as soon as that lab ships.
- "Run it here" plays the real generator in the page. The file tree fills in and any file can be opened. This is the one bold moment on the site. Everything around it stays quiet.
- A "Short version" link switches to one plain screen for recruiters.
- No intro animation and no loader. Nothing sits between the visitor and the content.
- Below the fold, a skills list. Every row has the skill, one plain sentence, and a link to where it can be inspected. A skill I can't demonstrate here stays on the resume page.

### Proof

The sentence I want a hiring manager to be able to finish: "I know he built this because..."

A `/verify` page and a build receipt on every page answer it. Each check comes with a command anyone can run.

- **Source.** The repo is public from the first commit. Every page shows the commit it was built from, the build time, and a link to the CI run.
- **Build.** CI packages the built site, attests it, and publishes the package and its hash.
- **Live files.** Anyone can compare the files the site serves against that package.
- **Identity.** A signed statement at `/proof.txt` ties together the domain, my GitHub account, and my signing key. A DNS record carries the key's fingerprint.
- **Review.** Every change after my first commit reached `main` through a pull request that I approved. CI won't deploy a commit that has none.
- **Headers.** The security headers the site promises are the ones it sends.

The page says what each check proves and what it doesn't. Three more pieces back it up:

- `/log` shows how many times the site has shipped and the time from commit to live, from real CI data.
- `/how-this-was-built` explains the process in my words. It ends with an open offer: pick any file in the repo and I'll walk you through it on a call.
- X-ray mode outlines each component on a page and shows its source file, the JavaScript it ships, and one line on why it's built that way.

How all of this works is in [architecture.md](architecture.md).

### One-liners

These are the centerpiece. They're the commands I use to start new work, published so anyone can use them. That sentence has to be true before the site says it, so the site keeps a short public list of what I've started with each one.

The URL is the whole interface:

```sh
curl --proto '=https' --tlsv1.2 -fsSL "https://jeremiahcarreon.com/new/service/billing-api?lang=python&cloud=aws" | sh
```

The same URL in a browser shows a "read before you run" page with every file, the script, and its hash. Adding `.tar.gz` gives a tarball. The rules are in [url-grammar.md](url-grammar.md).

- **`service`.** A small API service with production habits from the first commit. My view is that simple structure is what makes a team fast, so the defaults argue for one service that gets split when there's a reason. The approved defaults are in [service-defaults.md](service-defaults.md).
- **`agent`.** A multi-step AI workflow on LangGraph with human review built in. State is typed, tools come from an allowlist, and a retry loop takes reviewer feedback under a hard cap. An approval can arrive hours later. It runs in three modes that match how I roll AI out in production. Assisted holds every output for review. Automatic holds only the outputs under a confidence threshold. Unattended stops and notifies only on cases it hasn't seen. The scorer can be swapped, and the model provider is set by config. Notices go out by Slack webhook, email, or a generic webhook, and a reviewer approves, edits, or rejects from a CLI or a small HTTP API. A fake model lets `make demo` and CI run with no API key. An eval set runs as a regression test on every prompt change. Every run is logged with tokens and cost.
- **`mcp`.** An MCP server where every tool runs as the calling user, with that user's permissions enforced on the server. Sensitive fields are stripped before results reach the model. It ships with tests that prove a low-privilege user can't reach a restricted tool or field.
- **`audit`.** A read-only script that scores any existing repo against my defaults and prints a short report. It writes nothing and makes no network calls. It exits non-zero when checks fail, so it can run in CI, and it has a JSON output option.

A stranger pipes my script into their shell, so this is where "done right" has to be obvious. The URL is treated as hostile input. The same URL and template version always return the same bytes. A download that gets cut off runs nothing. The script uses no sudo, writes only inside the new folder, downloads nothing else, and reports nothing back.

CI generates every combination of tool, language, and cloud, then lints, tests, and builds each one. A status page shows each combination with the date it last passed. A language or cloud is published only after I've run it myself and can explain it.

### Playground

For readers who won't open a terminal. Pick a tool and options, watch the file tree update, open any file, then copy the command or download the files. It uses the same generator as the endpoint, and a test proves the two outputs match byte for byte.

### Labs

Four small demos, one for each claim in my summary. Each has a real endpoint, so a visitor can also drive it from their own terminal.

1. **Idempotent integrations.** Send an order event, drop the response on purpose, and watch the retry not create a duplicate. Turn idempotency off to see the double post.
2. **Ledgers that never rewrite history.** Try to edit a posted entry and get refused. Correct it with a reversing entry, and the balance stays explainable line by line.
3. **Permissions enforced by the platform, not the prompt.** Pick a role, then ask an agent for something that role shouldn't get. The request fails in the permission layer, and restricted fields never reach the model.
4. **AI that earns autonomy.** A workflow handles a batch of made-up support requests and gives each output a confidence score. A threshold slider decides which ones run without review. The visitor reviews the rest: approve, edit, or reject with a note. A rejection goes back with the note, up to a fixed number of tries.

State is kept per visitor and expires quickly. Requests are rate limited. Model output in the labs is scripted and labeled as scripted.

### Resume

One data file and four outputs, all generated in CI: a web page that prints cleanly, a one-page PDF that applicant tracking systems can parse, plain text, and JSON.

`curl https://jeremiahcarreon.com` returns a plain text card. Browsers get the normal page.

The public resume has to match my own resume file. If they ever disagree, my file wins.

### Smaller pieces

- Link previews that look right in LinkedIn, Slack, and email, because that's where this URL gets pasted.
- Structured data, a sitemap, `security.txt`, and a real 404 page.
- Counts of page views and tool requests, with no cookies and no fingerprinting. A short privacy note says so.

## Design

The site must not look like a template, and it must not look like the usual AI-generated developer portfolio.

The direction is the visual language of shipping paperwork: labels, packing slips, routing codes, and inspection tags. I have four reasons. I've spent years building software for a business that ships physical product. "Shipping" is also what engineers call getting software out the door. Almost no developer site looks like this. And it gives every proof feature a natural home.

The structure has to carry real data, never decoration.

- The build receipt is a shipping label. The tracking number is the commit. The ship date is the build time. The weight is the bytes the page transferred. The routing code is the Cloudflare location serving the visitor.
- Any barcode or QR code must scan and lead somewhere real.
- The skills list reads like a packing slip: the item, what it is, and where to inspect it.
- A check gets an inspection stamp only when it passed in CI.

Light background, black ink, and one signal color. Typographic and structural, with no cardboard textures, tape, or fake wear. At most two type families, both self-hosted. One orchestrated moment of motion, which is the scaffold run.

Two directions were mocked: the label and an engineering drawing sheet. I picked the label. The plan and both mocks are in [design/](design/plan.md).

## Words

These cover the site, the docs, and commit messages.

- First person, plain, direct. Short sentences nobody has to read twice.
- Make hard things sound easy. Never dress up easy things to sound smart.
- No em dashes. No semicolons. No buzzwords.
- Sentence case for headings and buttons. A button says what it does.
- Never self-deprecating, and never an apology for what the site doesn't cover.
- Professional, not personal. The about text is three sentences at most.

## Stack

- One public monorepo, public from the first commit, because the history is part of the proof.
- Astro with strict TypeScript. It ships almost no JavaScript by default, which makes the speed budget easy to hold.
- Vue 3 for interactive parts, loaded only where used. I know Vue well, and I need to be able to explain every component.
- Cloudflare Workers with static assets. One platform for pages and edge code, and nothing to keep running.
- One TypeScript generator package, used by the Worker, the playground, and the tests.
- Templates live in the repo as real files, so each one can be linted, built, and tested as a normal project.
- DNS, Worker config, and mail records in code. No dashboard-only settings.
- GitHub Actions for CI and deploys. After the first deploy, nothing ships from my laptop.
- No database. A lab that needs short-lived state uses the platform's own storage with an expiry.

## Quality bars

Budgets fail the build. They can be tightened. They are never loosened without my say.

- **Speed.** Lighthouse 100 in every category on desktop, and 95 or better for performance on mobile. The home page before interaction: 30 KB of compressed JavaScript at most, and 200 KB total including fonts. Content is readable with JavaScript off.
- **Accessibility.** WCAG 2.2 AA. Everything is reachable by keyboard with visible focus. Automated checks run in CI, and each phase gets a manual keyboard pass.
- **Security.** A strict Content Security Policy, HSTS, and the other standard headers. No third-party requests at all. Every endpoint checks its input against an allowlist, is rate limited, and has hostile-input tests.
- **Tests.** Unit tests for the generator and validation, end-to-end tests for the pages and labs, and the matrix for generated projects.

Done means tests written first and passing, checked on phone and desktop, inside the budgets, documented, deployed, verified on the live URL, and I can explain it.

## How the work gets done

My rule: I don't ship a change I can't explain.

- I plan and decide. The agent brings each decision with its reasoning and a recommendation.
- The agent prefers technology I already know. Nothing new goes public until I can explain it.
- Tests come first for anything with logic. For anything serious, the agent writes the tests first, in their own commit, and goes straight on to the code. I look at the serious tests when I approve the phase.
- The agent looks at its own work before I see it: screenshots at three widths, and every one-liner run in a clean container.
- Before a phase is done, a second agent session with fresh context checks it against this brief and the truth rules.
- Small commits, clear messages, and one feature per pull request.
- Each phase ends with a walkthrough: what was built, why, how to change it, and the ten questions a skeptical engineer is most likely to ask, with honest answers. I read it before I approve the phase.
- Real decisions get short records in `docs/adr/`.

My approval is on the record. The agent works under its own GitHub account, with its own key, on a machine that holds no GitHub login of mine. It can't push to this repo. Every change arrives as a pull request from its fork. A second AI session on my workstation reads each one as it lands and sends problems back. Nothing merges without my yes. I give one yes for a whole phase, at its end, after one rundown, or an earlier yes for pull requests I name. On that yes the session presses approve and merge with my login. I review the tests in detail, because they define what correct means. For the rest, that session reads each diff and gives me a summary before I approve. Each commit the agent writes names me as co-author, because I direct the work, and ends with a co-author line that names the model. The rules it works under are in [CLAUDE.md](../CLAUDE.md), and the machine is described in [agent-machine.md](agent-machine.md).

## Decisions from planning

- **Contact.** `me@jeremiahcarreon.com`, forwarded to my inbox. No phone number and no photo. My location reads "Southern California". Only my resume names my city, as my own copy does.
- **Roles.** Senior full-stack engineer, forward deployed engineer, and AI or solutions engineer. Remote, Pacific time, full time or contract.
- **Resume.** One general version is public.
- **Links.** The site links to my GitHub profile, not to single repos.
- **Hosting.** Cloudflare's free plan. The domain's DNS moves to Cloudflare and is kept in code.
- **Signing.** A new signing key that only I hold. The agent never has it.
- **License.** MIT for the code and the templates. A generated project belongs to whoever generated it. The site's text, its design, and my resume stay all rights reserved.
- **AI assistants and crawlers.** Allowed, and pointed at `/resume.txt` and `/resume.json`.
- **The first "Run it here".** Until the first one-liner ships, it runs `curl https://jeremiahcarreon.com`.
- **One path for changes.** After my first commit, every change is an agent pull request that I approve. Every commit the agent writes credits me as co-author, because I direct the work. When the words in a change are mine, the commit message says so.

## Phases

Each phase ends with a stop. If one runs long, scope gets cut and quality doesn't.

- **Phase 1, live.** The smallest site worth putting my name on: home, resume, the build receipt, `/verify`, and the budgets enforced in CI.
- **Phase 2a, first one-liner.** The generator and `service` in TypeScript.
- **Labs 1 and 2.**
- **Phase 2b, more of the first one-liner.** Laravel, Python, the playground, x-ray mode, and `/log`.
- **Phase 3, agent.** The `agent` scaffold and lab 4.
- **Phase 4, the rest.** Lab 3, `mcp`, `audit`, and the other clouds.

What's in and out of each one is in [phases.md](phases.md).

## What I won't build

- A chatbot that answers as me. It's a cost and abuse risk, and it's what every AI portfolio does.
- Skill bars, percentages, logo walls, testimonials, a blog, or a project gallery.
- Fake terminal typing, particle backgrounds, cursor effects, scroll hijacking, or parallax.
- Anything that needs a cookie banner.
