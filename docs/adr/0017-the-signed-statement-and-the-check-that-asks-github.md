# 17. The signed statement, and the check that asks GitHub

Status: accepted with pull request 30.

Note, 4 December 2026: the list of files that get a line by line read grew. [Record 19](0019-ci-marks-every-pull-request-that-touches-a-guard-file.md) has it. The check, its tests, and the key file are on that list now. Where this record says that only the workflow is, it describes how things stood when it was written.

Note, 4 December 2026: the check also runs once a day now, in a workflow of its own. Where this record says it does not run every day, it describes how things stood when it was written.

## Context

The brief asks for a signed statement at `/proof.txt` that ties together the domain, my GitHub account, and my signing key.

The agent writes the pull requests, so the repo can't be its own witness. A pull request could swap the statement, its signature, and the key file all together, and every test inside the repo would still agree.

## Decision

- I sign the statement with `ssh-keygen`, for the purpose `jeremiahcarreon.com`. A commit signature has the purpose `git`, so one of my commit signatures can't stand in for it.
- The statement must name the site and my GitHub account as whole words, and exactly one key, by its fingerprint. It is plain ASCII, so `curl` shows it the same everywhere.
- There are three files: `site/public/proof.txt`, `site/public/proof.txt.sig`, and my public key at `data/signing-key.pub`. The key file lets the tests run with no network.
- The copy of my key in the repo is not trusted on its own. On every pull request and on every push to `main`, CI asks GitHub's public API whether it lists that key as a signing key on my account. Only I can add a key there.
- That check passes only on a clear yes. A key that is not on the list fails at once. If GitHub can't be reached, the check tries three times, 2 and 4 seconds apart, and then fails.

## What follows

- An outage at GitHub's API turns CI red on every open pull request until someone runs the job again. I chose that over a check that passes on a guess.
- If I ever replace my signing key on GitHub, every pull request fails until one arrives with the new key file and a newly signed statement.
- A pull request runs its own copy of the check. One that edits the check, its tests, or the CI step could switch it off. Of those files, only the workflow is on the list that gets a line by line read.
- The check asks about my account by its name. If I ever rename the account, someone else could take the old name. The name in the code has to change before that.
- The check reads one page of 100 keys. A full page without my key fails, because there may be more.
- The check runs when CI runs, not every day. If my key came off GitHub while the repo was quiet, nothing would notice until the next pull request.
- A good signature shows that whoever holds the key on my GitHub account signed the statement. It can't show that the holder is me in person.
- The agent can't sign. I sign on my workstation and send both files in.
