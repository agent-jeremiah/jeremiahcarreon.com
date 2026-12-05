# 22. One workflow on main gates, checks, and publishes the package

Status: proposed with the pull request that adds it. Its number is 22 because records 20 and 21 are in pull requests 37 and 40.

## Context

Two workflows ran on every push to `main`: CI and the review gate. Neither waited for the other, and nothing was packed. The plan has the gate first, then the checks, then an attested package, then the deploy. Two things in that plan needed a decision before any code.

The gate asked about the commits in one push. Say a run failed at the gate, or was dropped because a newer merge was waiting. The next run asked only about the next merge. The earlier merge would then go live inside the later one, and the gate would never have asked about it.

The package could be built in a job of its own, after the checks. Then the files that ship would be a second build, and no test would have run against them.

## Decision

- One workflow, `deploy.yml`, runs on a push to `main`. It calls the review gate, then CI, and then it publishes. CI and the gate no longer run on a push by themselves.
- The gate asks about every commit on the main line after the last one that has a package. A package is published only after the gate and every check passed. So a commit with a package is one the gate has passed, along with every commit before it. While no commit has a package, the gate asks about the whole history.
- CI's last step packs the built site when the deploy workflow asks. The package holds the very files the browser tests and Lighthouse ran against.
- A separate job attests the package and publishes it. It is the only job that may write. It checks out nothing and runs no code from this repo. It uses two pinned actions, git, and GitHub's command line tool.
- Each package is a GitHub release. Its tag is `site-` and the full commit ID. It holds the package, a file with the package's hash, and the attestation.
- A commit gets one package. A second run of the whole workflow stops before it attests anything.
- One run at a time, and a run that has started is never cut short. If merges pile up, the newest one waits and the ones between are dropped.

## What follows

- Nothing is published unless the gate and every check passed on the merged commit.
- A dropped run costs nothing. The next run asks about its commits.
- A commit that fails the gate blocks every deploy after it. That is on purpose. The way out is a pull request that I approve, and it would have to change the gate's own code, which is a guard file.
- To try a failed job again, I re-run only the failed jobs. A re-run of everything is refused once the commit has a package. A second build has another build time in it, so it would be another package.
- The repo's release page gets one entry for each merge.
- The first run on `main` asks about every merge so far. The agent ran the gate that way on 5 December 2026, and all 35 merges up to then passed.

## What it can't do

- It can't stop someone with write access from making a tag by hand. A tag named for a commit would move the start of the gate's range to that commit. I am the only person with write access, and the agent's fork can't make a tag here. GitHub can also lock a published release and its tag. That is a setting on the repo. On 5 December 2026, GitHub's API said it was off.
- It does not prove the package can be rebuilt bit for bit. Record 13 says why.
- It does not deploy. The job that sends the package to Cloudflare comes next.
