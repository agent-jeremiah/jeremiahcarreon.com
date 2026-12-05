# 26. The page on how this was built takes each claim from its source

Status: proposed with the pull request that adds it. Its number is 26 because records 20 to 25 are in pull requests 37, 40, 42, 43, 44, and 45.

## Context

The brief asks for a page at `/how-this-was-built` that explains the process in my words, links to the decision records, and ends with an open offer. The plan also asked for two counts: how many pull requests from the agent merged, and how many I sent back.

A page like that is easy to get wrong over time. The rules change and the page stays. A count is typed in once and goes stale. The truth rules say a number is measured or it doesn't appear, and that a page never claims I review every change or read every line.

## Decision

- The page's words on review are the ones at the top of `CLAUDE.md`, word for word. Its words on when changes merge, and on who presses approve, are the rule from the same file. A test reads the file and the page, and fails if either moves without the other.
- A test holds the page against a list of claims the truth rules forbid: that I review every change, that I read every line, that the site was written by hand. The same test plants each claim to show the check finds it.
- The count of merged pull requests is read from git when the site is built. It is the number of merges on the main line whose subject is the one GitHub's merge button writes for a pull request from the agent's account. The count links to GitHub's own list.
- The count is read from the main line only. A merge on a side branch with the same words is not counted. A test builds a small repo to hold that.
- A clone with only part of the history gives no count, and the page then shows none. CI fetches the whole history, and a test holds that it does.
- The page shows no count of changes I sent back. Problems go back to the agent through the second AI session, and not through a review on GitHub. GitHub holds only approvals. The page says so in plain words.
- The list of decision records is the folder `docs/adr`, read when the site is built. Each row links to its file at the commit the site was built from, so a link can't point at a file that later moved.
- A record whose file name or first line can't be read stops the build. The list is never quietly short.
- The page ends with the offer from the brief, and my public email address.

## What follows

- A new decision record joins the page's list when its pull request merges. Nobody has to add it.
- A change to the review words in `CLAUDE.md` fails a test until the page says the same.
- The count on the live site is right for the commit it was built from. Each merge deploys a new build, so it keeps up.
- If I later want the count of changes sent back, it needs a public source first. One way: the second session leaves each problem as a review on the pull request, with my login and on my word. Then GitHub holds the count, and the page can read it.

## What it can't do

- The count trusts the words in a merge commit's subject. The review gate is what checks that each merge on the main line really is an approved pull request from the agent's fork. The page counts. The gate proves.
- The page can't show who pressed approve, or what I read. It says so.
- The titles in the list are the records' own headings. A heading with Markdown marks in it would show those marks.
