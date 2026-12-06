# 45. The samples' Terraform is checked with no account

Status: proposed with the pull request that adds it. It is a suggestion, and I have not seen it yet. If another pull request takes number 45 first, this one moves to the next free number.

## Context

I asked for infrastructure as code with the samples, inside what my resume lists: AWS, Docker, Terraform, and GitHub Actions. The repo holds no AWS key, and nothing may cost money.

## Decision

- Each sample keeps its Terraform in its own folder, `samples/<name>/deploy/aws/`, apart from the app's code.
- It follows the approved service defaults: ECS for containers, with Express Mode for a web service, the smallest managed Postgres with its password in the secret store, deploys through GitHub OIDC with no stored key, and one teardown command.
- CI checks it in its own workflow with its own path filter: `terraform fmt -check`, `terraform validate`, and a plan against a mocked provider with `terraform test`. It runs Terraform's official image, pinned by digest. The provider's version and hashes are in the lock file. Nothing is ever applied.
- `resources.json` lists what the module makes, for the site's Deploy tab. A script makes it from the `.tf` files, and CI fails if it is out of date.
- `deploy/site.json` lists the files the MCP server may hand out.
- Kubernetes is left out, as the approved defaults leave it out.

## What follows

- The first real apply is mine to run, in my own account, when I choose.
- The sample needs a Postgres connection, a Postgres form of the ledger's triggers, and real outside services before a run works on AWS. The module's README says so.

## What it can't do

- A plan against a mocked provider can't show that AWS would accept every setting. Only a real apply can.

## A later note

6 December 2026. The sample's second pass made the run a queued job on Laravel's database queue, with its own tries and backoff, and added migrations with an append-only ledger. So the module now has no SQS queue: the queue is the `jobs` table, and a job that failed on every try is in `failed_jobs`. The worker works the database queue and prints one JSON line per job. The alarm counts the lines marked `"status": "failed"`. A task runs the migrations before a new version starts. The workflow is named `iac-laravel-php-aws.yml`, because names that start with `sample-` are kept for the workflows that run a sample's own commands.
