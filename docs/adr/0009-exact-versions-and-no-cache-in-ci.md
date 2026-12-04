# 9. Exact versions, and no cache in CI

Status: accepted with pull request 7.

## Context

A build that passes in CI should be the build that passed on the agent's machine. And one CI run should not be able to hand anything to a later run.

## Decision

- Every package is listed at one exact version, and the lockfile is committed. CI installs from the lockfile and fails if it is out of date.
- The Node and pnpm versions are written in two files. CI and the agent's machine both read them.
- Every GitHub action is named by its full commit, not by a tag. A tag can be moved. A commit can't.
- CI keeps no cache between runs.

## What follows

- An update is always a commit that someone can read.
- A test checks every workflow file for an action that is not pinned.
- When a release is only a day or two old, the agent takes the one before it. That happened twice in the first two days, for Prettier and for one GitHub action.
- Without a cache, each run installs everything again, the test browser included. Over twelve passing runs on 4 December 2026, that took between 25 and 65 seconds a run. The browser was the larger part each time.
