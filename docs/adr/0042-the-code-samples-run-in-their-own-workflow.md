# 42. The code samples run in their own workflow

Status: proposed with the pull request that adds it. Its number is 42 because records 33 to 41 are in open pull requests.

## Context

The stage page will get a code view. It shows a small sample project, starting with Laravel on PHP, and the commands that run it. The rule is that every command the site prints runs in CI exactly as printed.

The sample is PHP in Docker. The site's CI installs Node.js and runs the site's checks. It has no reason to build a PHP image, and the required check on `main` is CI. Record 22 made `deploy.yml` the only workflow that runs on a push to `main`, because it gates, checks, and publishes.

## Decision

- Each sample lives under `samples/`, and runs in Docker only, on images pinned by tag and digest.
- Each sample gets its own workflow, `sample-<name>.yml`, such as `sample-laravel-php.yml`. It runs the sample's two commands, exactly as its `site.json` lists them. It runs on a pull request and on a push to `main`, only when that sample or its workflow changes. GitHub's path filters apply to a whole workflow, so one file for each sample keeps a change to one sample from running the others.
- It may only read the repo. It uses no secret and publishes nothing.
- It is not a required check. The site's own CI never waits on it.
- The deploy test that held `deploy.yml` as the only workflow on a push now lets the `sample-<name>.yml` workflows run on a push too, and only with a read-only token. One test, `sample-workflows.test.ts`, holds every sample workflow to the rules above, so a new sample adds a workflow and no new test.

## What follows

- A change to a sample is checked on its pull request, and again on `main` after the merge.
- A change that touches only the site never builds the PHP image.
- A later sample, such as one in Go or Rust, adds its own `sample-<name>.yml`. Steps between the checkout and the two commands may only use pinned actions, such as a build cache.

## What it can't do

- It is not required, so a red run does not block a merge. I see it in the checks list of the pull request.
- It does not tie the code view to the sample yet. The site will read `site.json` and the step markers when the code view is built.
