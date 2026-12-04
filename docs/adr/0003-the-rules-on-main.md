# 3. The rules on main

Status: accepted in Phase 0.

## Context

The history of this repo is part of the proof. A visitor should be able to see who wrote each change and who approved it, and trust that the record was not rewritten.

## Decision

The `main` branch has these rules, and nobody is on the bypass list:

- A change arrives only as a pull request with one approval.
- The approval must be on the latest push. New commits dismiss an older approval.
- Every commit is signed.
- Merge commits only. No squash merges and no rebase merges.
- No force pushes, and the branch can't be deleted.

The rules live in the repo as `.github/rulesets/main.json`. I apply them with my own login, because the agent can't.

## What follows

- Merge commits keep the agent's signed commits on `main`. A squash or a rebase would replace them with new commits, and the agent's signatures would be gone.
- Every commit uses a GitHub noreply address. No personal or work address goes into history.
- GitHub shows the rules to everyone, but hides the list of who may bypass them. So the record for each change is the proof, not the rules.
- No workflow uses `pull_request_target` or `workflow_run`. Both can run with the repo's own rights on behalf of a pull request from a fork.
