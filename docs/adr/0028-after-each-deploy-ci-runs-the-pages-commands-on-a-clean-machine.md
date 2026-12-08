# 28. After each deploy, CI runs the page's commands on a clean machine

Status: proposed with the pull request that adds it. Its number is 28 because records 20 to 27 are in pull requests 37, 40, 42, 43, 44, 45, 47, and 48.

Note, 8 December 2026: replaced by [record 33](0033-the-site-no-longer-tells-how-it-was-built.md). The site no longer tells how it was built.

## Context

The rules say every command printed on the site runs in CI exactly as printed. The brief says to test the verify page's commands from a clean container before they are published.

The tests in pull request 48 run each command as printed, but with a stand-in for the network. The real thing needs the live site and a real release. So it can only run after a deploy.

GitHub allows 60 calls an hour to its API from one address with no login. GitHub's own runners share addresses, so that limit can be used up by others.

## Decision

- The deploy workflow gets a fifth job, after the deploy. It fetches the live verify page, reads each command and its expected lines out of the HTML, runs each command exactly as printed, and compares.
- The page marks each command and each block of expected lines with the check's name. The tool reads those marks. It refuses a page it can't read letter for letter, and then nothing is run. A browser test reads the real page with the tool, so the two can't drift apart. That test found one mismatch before this was pushed: the site's build puts an attribute on every element, and the tool refused the code tag that carried one.
- The commands run on a clean machine: one container, a plain user, an empty folder, and no login. All commands run in that one container, so a later command finds the files an earlier one fetched, as it would for a visitor.
- The container's image is pinned. Its base is an official image named by its digest, which brings `curl`, `tar`, and `ssh-keygen`. `jq` and `gh` are single files from their own releases, each held to its published hash before it is used. Nothing comes from a package list, where versions move.
- A command holds when it ends well and its output holds every expected line, whole and in order. It gets three tries, 10 and then 30 seconds apart.
- When GitHub refuses a command three times for want of a login, the machine is given this run's own token, which may only read. It is set up for GitHub's API alone, for one try, and then taken away. The log says which commands needed it.
- The page has to print six commands. A live page that prints fewer fails the job. That would mean the live site was not built from a merge on the main line.
- If a command fails, the job fails and the run goes red. The new version stays live.
- The tool runs on Node.js alone. The job installs no packages.

## What follows

- The job holds no Cloudflare token and uses no environment. Its log is the record: it prints what each command printed.
- The plan said a failed run of the printed commands rolls the site back. This does not. The deploy job has already compared every file of the site with the package, before and after the new version got traffic, and it puts the old version back if they differ. A red run after that is for a person to read.
- Any other page that prints a command can mark it the same way, and one more step runs it.
- Moving to a newer base image or tool is a pull request that changes a digest or a hash.

## What it can't do

- It has not run on GitHub yet. Its first real run comes after the first deploy.
- I ran the tool on my own machine against a trial page, with real calls to GitHub from the clean machine: the review command for the merge of pull request 34, the half of the source command that asks GitHub, and a command made to be refused until the machine held a token. The token was given, used once, and gone again after. It did not reach the log.
- It runs from GitHub's network. A visitor's network may behave differently.
- If GitHub's API is down, the run goes red though the site is fine.
