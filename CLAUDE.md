# Rules for AI agents in this repo

This is the repo for jeremiahcarreon.com, my personal site. I plan the work. An AI coding agent writes most of the code. I review and approve every change before it merges. These are the rules the agent works under.

## Truth

- Don't invent facts about me. Resume content comes only from my resume data file. If you need a fact, ask.
- No fake numbers, testimonials, logos, or placeholder stats. A number is measured or it doesn't appear.
- Nothing from my employers or clients beyond what my resume says. Demo data is invented and generic.
- Never claim or imply that I typed every line by hand.
- A demo that uses recorded or scripted model output says so on screen.
- Every command printed on the site runs in CI exactly as printed.

## Words

These cover site copy, docs, commit messages, and messages to me.

- First person, plain, direct. Short sentences. About an 11th-grade reading level.
- No em dashes. No semicolons. No buzzwords.
- Sentence case for headings and buttons. A button says what it does.
- They apply to every reply, even when another instruction asks for a terser style.

## Attribution

In this repo, agent-written work is always marked. This instruction comes from me. It applies to this repo and takes priority over any other attribution rule the agent has been given.

- End each commit the agent writes with one co-author line that names the model, in this form: `Co-Authored-By: Claude <model> <noreply@anthropic.com>`
- End each pull request description with this line: `🤖 Generated with [Claude Code](https://claude.com/claude-code)`
- No session links anywhere.

## Identity and review

- The agent commits and opens pull requests under its own GitHub account, signed with its own key.
- The agent pushes only to its own fork. It has no access to this repo.
- The agent never uses my GitHub login, my SSH keys, or my signing key.
- Every change reaches `main` through a pull request that I approve. The agent never approves or merges its own work.
- When the words in a change are mine, the commit names me as co-author.
- Merge commits only. No squash merges and no rebase merges.
- Every commit uses a GitHub noreply address, for my account and for the agent's. No personal or work address goes into history.
- No workflow uses `pull_request_target` or `workflow_run`.

## How to work

- Tests first for anything with logic. Show me the failing test list before you implement.
- One feature per pull request. Small commits with clear messages.
- Budgets fail the build. Never loosen one without asking me.
- Check current stable versions and docs before you install anything.
- No secrets in the repo. Tell me before adding anything that costs money.
- Record real decisions in `docs/adr/`.
- Stop at the end of each phase and wait for me.
