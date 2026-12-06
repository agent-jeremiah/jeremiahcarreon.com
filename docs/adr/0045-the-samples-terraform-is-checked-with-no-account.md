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
- The sample needs a Postgres connection and the SQS driver before a run works on AWS. The module's README says so.

## What it can't do

- A plan against a mocked provider can't show that AWS would accept every setting. Only a real apply can.
