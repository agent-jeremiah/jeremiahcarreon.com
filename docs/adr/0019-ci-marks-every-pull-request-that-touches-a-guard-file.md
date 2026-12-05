# 19. CI marks every pull request that touches a guard file

Status: accepted with pull request 34.

## Context

Some files can weaken the process if they change. A second AI session reads every change to one line by line before I approve. Until now that read rested on the agent saying, at the top of a pull request, that it touched such a file. The architecture note already said that CI marks those pull requests. Nothing did.

The list was also too short. It named the workflows, `CLAUDE.md`, the repo rules, and the scripts in `infra/agent-vm/`. Review of the first tests found files outside it that can do as much harm. The agent showed that one line in `pnpm-workspace.yaml` makes every `pnpm run` command that CI uses pass without doing anything.

Pull request 34 holds the evidence for what this record says about git, pnpm, Yarn, and GitHub.

## Decision

- One CI step finds the files a change touches and holds them against a list. It puts a yellow note on each guard file, and one more that gives the count. Its log lists them all.
- It marks, and I decide. Touching a guard file never fails the build. A check that goes red on purpose would teach everyone to ignore red. The step fails only when it can't read the commits, because a quiet pass would look the same as "no guard file".
- The judge is `main`'s copy of the tool, not the copy in the change. So a change can't alter the list it is judged by. The step takes `main`'s copy from the commit GitHub records as the pull request's base.
- The step runs right after the checkout, on the Node.js the runner comes with. One of the install steps after it runs a program in the change's own folder, and a file there can make that program run another file. With the step first, nothing but git has read the change's files.
- A file's name is printed as it is only when it is made of plain characters. GitHub obeys certain lines in a step's output, and a pull request picks its own file names.
- The exact list is one table in `tools/guard-files.ts`, and its tests pin it. By kind, the guard files are:
  - everything in `.github/`
  - the files that set up an AI session: `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, and `.mcp.json` in any folder, and everything in a `.claude/` folder
  - everything in `infra/agent-vm/`
  - everything in `tools/`, and the copy of my public signing key
  - the files that decide what CI installs and runs: `package.json`, pnpm's workspace file, lockfile, and hooks file, and the settings of the test runners
  - the files that set or check the Lighthouse, JavaScript, and page weight budgets
  - `.gitattributes`, which can hide a file's diff on GitHub
  - a link, a plain file, or a submodule that has a guard folder's own name
- The lint, format, and type settings are not on the list. My rules don't single them out, and the second session reads every diff anyway.

## What follows

- The read no longer rests on the agent saying so. The agent still says so at the top of the pull request.
- The mark does not check that the read happened.
- A change that takes the step out of the workflow, and takes out the tests that watch it, gets no mark. The second session's read of the workflow's diff has to catch that.
- The notice does not follow a link, and it does not follow what a guard file names, such as a file that `CLAUDE.md` imports or a script that a workflow runs. A link at a guard folder's name should be refused at review.
- A pull request's CI runs that pull request's own code. A change that sets out to fake a green run has many ways to do it. The notice can only run before any of that code does.
- A change to the list is judged by the old list. It takes effect once it is on `main`.
- GitHub sets a pull request's base when the pull request is opened. In pull request 34 it stayed there when `main` moved on. So a pull request is judged by the list as `main` had it when it was opened. One that was opened before `main` had the tool is judged by its own copy for as long as it stays open.
- If a branch merges a newer `main` in, the notice also marks the guard files that `main` changed in between. It marks too many then, and never too few.
- If a later runner image comes with a Node.js that can't run the tool, the step fails, and the log shows why.
- The second session made three smaller calls while it checked the tests, and I have not ruled on them. `.node-version` is not on the list. A link in a guard folder's place gets a reason of its own. `AGENTS.local.md`, `AGENTS.override.md`, and `.agents/` are not on the list.
- Still open: whether the browser tests that hold the accessibility, header, and third-party budgets should count.
