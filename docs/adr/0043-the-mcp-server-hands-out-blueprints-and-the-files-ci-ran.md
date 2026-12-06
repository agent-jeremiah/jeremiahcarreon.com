# 43. The MCP server hands out blueprints, and the files CI ran

Status: proposed with the pull request that adds it. It is a suggestion, and I have not seen it yet. Its number is 43 because 42 is in pull request 80.

## Context

I want the MCP server to help a developer go from nothing to a deployed first version fast, for any job on my site, and not only prior authorization. The plan in pull request 36 says the server is a second door to the same starting points, and that a developer has to be able to trust what it hands out.

## Decision

- Every job on the site is a blueprint in five parts: Watch (the scene), Read (the code), Build (a walk through building it), Deploy (infrastructure as code), and Operate (health, logs, and alerts).
- The jobs, their order, and their "In production" marks come from `site/src/data/build-items.ts`. The server imports that file, so the two can't differ.
- The checklists take their titles from my summary on the site, and quote my approved service defaults by number. Every other step is marked "Suggestion. Waits on Jeremiah" until I confirm it.
- Sample files are read at build time. Each folder in `samples/` has a `site.json` that lists its files. `mcp/bundle-samples.ts` reads only those, byte for byte, with a SHA-256 of each, into `mcp/src/generated/bundle.json`. Wrangler runs it before every deploy, and the package's test script runs it first too. The Worker imports it by the name `mcp-bundle`, which `mcp/wrangler.jsonc` points at the file, so lint and type checks pass before the file exists. The file is not committed, so it can't go stale.
- The build stops on a path outside the sample, a link, a file named like a secret, a private key, a file that is not UTF-8 text, a file over 64 KB, or samples over 512 KB together.
- Each job also has a test plan: five named tests to write before any code, the normal run and the four troubles the site shows. That is how I work, made into a tool.
- The server says what it is: the commit it was built from, when, its protocol versions, its tools, and where its code is. The build script records the commit and time.
- The server still keeps nothing, takes no key, binds nothing, and runs on the free plan.

## What follows

- When the samples land in `samples/`, the server hands them out with no change to its code.
- A deploy of the server must come from a commit whose samples CI ran. Deploying from CI is still a follow-up.

## What it can't do

- It can't show that a developer runs the files unchanged. It can give each file's SHA-256 and where the same file sits in the repo.
