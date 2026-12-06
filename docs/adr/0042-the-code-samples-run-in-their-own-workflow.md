# 42. The code samples run in their own workflow

Status: proposed with the pull request that adds it. Its number is 42 because records 33 to 41 are in open pull requests.

## Context

The stage page will get a code view. It shows a small sample project, starting with Laravel on PHP, and the commands that run it. The rule is that every command the site prints runs in CI exactly as printed.

The sample is PHP in Docker. The site's CI installs Node.js and runs the site's checks. It has no reason to build a PHP image, and the required check on `main` is CI. Record 22 made `deploy.yml` the only workflow that runs on a push to `main`, because it gates, checks, and publishes.

## Decision

- Each sample lives under `samples/`, and runs in Docker only, on images pinned by tag and digest.
- One more workflow, `samples.yml`, runs the sample's two commands, exactly as its `site.json` lists them. It runs on a pull request and on a push to `main`, only when the sample or the workflow changes.
- It may only read the repo. It uses no secret and publishes nothing.
- It is not a required check. The site's own CI never waits on it.
- The deploy test that held `deploy.yml` as the only workflow on a push now names `samples.yml` too. A test holds `samples.yml` to the rules above.

## What follows

- A change to a sample is checked on its pull request, and again on `main` after the merge.
- A change that touches only the site never builds the PHP image.
- A later sample, such as one in Go or Rust, can add its own job to this workflow and its folder to the path filter.

## What it can't do

- It is not required, so a red run does not block a merge. I see it in the checks list of the pull request.
- It does not tie the code view to the sample yet. The site will read `site.json` and the step markers when the code view is built.
