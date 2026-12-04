# 7. One required CI check, without the up-to-date setting

Status: proposed on 3 December 2026. It is accepted when this record merges.

## Context

CI now runs on every pull request. The rules on `main` can require a check to pass before a merge.

GitHub offers a stricter setting on top: a pull request must also be up to date with `main`. I review pull requests in batches. With that setting on, each merge would force a new push to every other open pull request. A new push dismisses my approval, and I can't approve a push I made myself.

## Decision

- The rules require one check, named `CI`, from GitHub Actions.
- CI is one job with that name. New checks are added to it as steps.
- A pull request does not have to be up to date with `main` to merge.

## What follows

- The rules file doesn't change each time CI gains a step.
- Two pull requests can each pass alone and still break `main` together. CI runs again on `main` after every merge, so a break shows up at once.
- The deploy job will refuse to ship a build that didn't pass.
- If CI is ever split into several jobs, one last job named `CI` has to wait for the others, so the required name stays the same.
