# 30. A daily job holds the environments and the lock on releases

Status: proposed with the pull request that adds it.

## Context

Two of GitHub's settings guard the deploy, and neither is in a file that GitHub reads. So no pull request shows a change to them.

- Each Cloudflare token lives in a GitHub environment: `production`, `zone-report`, or `zone-apply`. Each one has to let only `main` use it. If one is opened, a job on any branch of this repo could name it and read its token. And GitHub makes an environment by itself, with no rule at all, the first time a job names one that is not there.
- GitHub can lock each published release and its tag. Record 22 publishes each package as a release.

GitHub shows an environment's branch rule to everyone. It shows the setting for the lock only to an admin of the repo. But each release says in public whether it is locked.

## Decision

- `infra/github/environments.json` lists the environments, the one branch that may use them, and a sentence on why each is held.
- `tools/check-environments.ts` asks GitHub about each one. An environment passes only when it is there and has exactly one rule: the branch `main`, by its whole name. A missing environment, no rule, "protected branches", a pattern, a tag, or a second rule fails the run, and the log says which.
- The same run reads the lock off the package that was published last. With no package yet, there is nothing to hold, and that part passes.
- An answer the tool can't read is never counted as fine. That run ends with an exit code of its own, so a failed question does not look like an open environment.
- The job runs every day, and when I start it by hand. It uses no environment and holds no secret. Everything it reads is public.
- The job sends the run's own read-only token, because GitHub allows few questions an hour without one. If GitHub tells that token no, or not found, the same question goes out once more with no token. The log says how often that happened.
- A test holds the file to the workflows. The file has to list every environment that a job names, and no other.
- The tool needs no installed packages.
- The log is public. A name that GitHub sends is printed on one line, and it can't give GitHub's runner an order.

## What follows

- An opened environment shows up as a failed job within a day.
- A workflow that names a new environment fails CI until the file lists it.
- The job fails until I make the three environments by hand. That is the reminder to make them before a job names them.

## What it can't do

- It reads the lock off a published package. If the setting is turned off, the job notices after the next package is published, and not before.
- A day can pass between a change and the failed job.
- It can't see an environment's secrets, its reviewers, or who may change it. GitHub shows those to an admin only.
- It reads the 100 newest releases, as GitHub lists them.
- It has not run on GitHub yet. Its first run there shows whether the run's own token may ask these questions.
