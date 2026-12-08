# 32. The verify page's commands also run every day

Status: proposed with the pull request that adds it. Its number is 32 because records 30 and 31 are in pull requests 52 and 53.

Note, 8 December 2026: replaced by [record 33](0033-the-site-no-longer-tells-how-it-was-built.md). The site no longer tells how it was built.

## Context

Record 28 runs every command the verify page prints, once, after each deploy. Between deploys nothing holds the live site against its package, and deploys can be weeks apart.

The live site can change with no deploy from CI:

- A feature turned on at Cloudflare can rewrite a page, or take the place of a file. Record 31 leaves two such features out of the zone's file, and holds them by what they do.
- Someone with my Cloudflare login can deploy by hand.
- A signing key can be taken off my GitHub account.

## Decision

- One more workflow runs every day, and when I start it by hand. It has the four steps of the job that runs after a deploy: check out, install Node.js, build the clean machine, and run every command the live verify page prints.
- A test holds its steps to the deploy job's, step for step. So the two can't drift apart.
- It may only read the repo. It uses no environment and holds no secret.
- A failed run goes red, and a person reads it. Nothing is rolled back.

## What follows

- A change on the live site that breaks a check shows within a day, and not at the next deploy.
- The claims on the verify page are tested every day, with the very commands a visitor would run.
- Until the site is live, this job fails every day.

## What it can't do

- It has not run on GitHub yet. It can't pass before the first deploy.
- It sees the site from where GitHub's machines are. A visitor's network may behave differently.
- It can't say which change broke a check. Its log shows what each command printed.
- If GitHub's API is down, the run goes red though the site is fine.
