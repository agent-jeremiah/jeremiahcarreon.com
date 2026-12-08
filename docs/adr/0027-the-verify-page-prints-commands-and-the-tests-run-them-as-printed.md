# 27. The verify page prints commands, and the tests run them as printed

Status: proposed with the pull request that adds it. Its number is 27 because records 20 to 26 are in pull requests 37, 40, 42, 43, 44, 45, and 47.

Note, 8 December 2026: replaced by [record 33](0033-the-site-no-longer-tells-how-it-was-built.md). The site no longer tells how it was built.

## Context

The brief asks for a page at `/verify` with six checks. Each check comes with a command anyone can run, and the page says what each check proves and what it doesn't. The brief also says: work out the exact commands, test them from a clean container, and only then publish them.

A command on that page is pasted into a stranger's terminal. It has to be safe to paste, and it has to give the right answer when something is wrong, not only when all is well.

The site was not live when this was built. There was no release, no package, and nothing served from the real domain.

## Decision

- Each check is a short block of plain sh, printed on the page. No script is fetched and run. What a visitor runs is what they read.
- The commands use `curl`, `jq`, `tar`, `ssh-keygen`, and `gh`. None needs a login. They need no `git`, no `dig`, and no tool for hashes. Bytes are compared with `cmp`, and the attestation covers the package.
- One function makes all six commands from the facts of the build. Every value it puts into a command is checked first: the commit, the pull request's number and last commit, the site, the repo, the agent's account, the purpose of the signature, and each header's name. A value that could change what a command does stops the build.
- A command talks only to this site and to GitHub, over https. It runs nothing that changes the machine. It writes only into the folder it runs in. It sets no name that a shell keeps for itself, so it can be pasted into zsh as well. In zsh, `path` is the list of folders that programs are found in.
- A command prints lines a person can read, and the page shows the lines to expect. Its steps are joined so that it stops at the first step that fails.
- No line of a command is longer than 94 characters. That fits the page's column on a desktop, so a command there never scrolls sideways.
- The build check prints one line from the signed certificate: which workflow built the package, from which commit, on what kind of machine. `gh` prints nothing when it is not on a terminal, so the command asks it for the answer as data.
- The live files check downloads each file to disk and then compares. A failed download is never taken for an empty file. It asks for each file at the address Cloudflare serves it from, and it follows no redirect.
- The source and review checks ask GitHub's public API. All six commands make four such calls. GitHub allows 60 an hour without a login.
- A copy of the site that was not built from a merge on the main line has no package and no pull request. There, four checks print no command and say why. Identity and headers print theirs in every build. A build with changes that are not in its commit is such a copy too.
- The tests run each command exactly as the page prints it, in sh, bash, and zsh, with the real `jq`, `tar`, `cmp`, `grep`, and `ssh-keygen`. Only the network is a stand-in. `curl` and `gh` answer from a made-up world that each test sets up. The package in that world is made by the repo's own packager. The statement is signed with a key the test makes.
- Each check is run when all is well and when one thing is wrong: a changed file, a missing file, a changed package, another workflow, another key, another account's approval, a missing header.
- ShellCheck reads every command.

## What follows

- A change to a command is a change to one function, and the tests run the new command as printed.
- The page's words on review are the ones at the top of `CLAUDE.md`. A test holds them to the file, as it does for the page on how this was built.
- The identity check does not ask DNS yet. The record with the key's fingerprint comes with the zone's DNS pull request, and that one adds the line to the command.
- The home page's address gives the text card to `curl` once the rule for that exists. The pull request that adds the rule has to make the live files check ask for HTML.
- Running each command against the real site, in a clean container, after every deploy, is the next pull request.

## What it can't do

- The stand-ins answer the way GitHub and `gh` answered when I tried them on 5 December 2026. If either changes its answers, these tests would not notice. The run after each deploy would.
- Three things ran for real that day, in a clean container with no login: the review check as printed, for the merge of pull request 34. The identity check, but for the download of the statement from the site. And the half of the source check that asks GitHub. The build check, the live files check, and the headers check wait for the first release and the live site.
- The live files check does not notice a file the site serves that the package does not hold.
- The review check shows which account approved which commit. It can't show who pressed approve, or what I read. The page says so.
- A visitor whose network shares one address with many others may run into GitHub's limit of 60 calls an hour.
