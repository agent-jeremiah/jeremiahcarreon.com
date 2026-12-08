# 33. The site no longer tells how it was built

Status: proposed with the pull request that adds it.

This record replaces records 10, 26, 27, 28, 29, and 32. Those records stay as they were written.

## Context

The site set out to prove how it was built. A page told the story of the process. A verify page printed six commands anyone could run, and CI ran them after each deploy and once a day. A build receipt at the foot of every page showed the commit, with a barcode and a QR code.

The receipt, the barcode, and the QR code already went with the label look on 6 December 2026. The two pages and the runs of their commands were still there.

On 8 December 2026 I said: "lets remove the "how it was built" and all the commit stuff because at this point i'm not trying to prove anything about the process of how it was built. i may even decide to make the repo private"

The site is now a timeline of my work, with a post for each piece.

## Decision

- `/how-this-was-built` and `/verify` are gone. Their old addresses answer with the 404 page. There are no redirects.
- No page links to the site's repo, to a commit, to a pull request, or to a CI run.
- No page and no build step reads git history or asks GitHub for anything. The repo can go private and the site still builds.
- The deploy no longer runs the verify page's commands, and the daily run of them is gone.
- The shared foot keeps its one line, "An AI coding agent writes most of the code.", with no links.

## What it replaces

- Record 10, our own barcode encoder. It drew the commit on the receipt. Both are gone.
- Record 26, the page on how this was built.
- Record 27, the verify page and its printed commands.
- Record 28, the run of those commands after each deploy.
- Record 29, the build receipt and its QR code.
- Record 32, the daily run of those commands.

## What stays

- The review gate, the checks, the package, its attestation, and the deploy that compares the live site with the package. Records 22 and 23 still hold.
- The signed statement at `/proof.txt`, and the check that GitHub lists my signing key. Record 17 still holds. The statement names the repo in its own words. It is signed, so it stays as it is.
- The resume, the job pages, the prior authorization demo, `/short`, `card.txt`, and the link preview picture.

## What follows

- Nothing on the site checks itself against the repo anymore. A visitor can't confirm from the site which commit they are looking at.
- `card.txt` no longer has its line with the repo's address.
- If the repo goes private, the deploy needs a look first. It fetches its package from the release's public address with no login, and that fails on a private repo. The attestation check may need changes too.
