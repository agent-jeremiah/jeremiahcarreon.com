# Rules for AI agents in this repo

This is the repo for jeremiahcarreon.com, my personal site. An AI coding agent writes most of the code. I set the direction and approve every change. I review the tests in detail, because they define what correct means. For the rest, a second AI session reads each diff and gives me a summary before I approve. These are the rules the agent works under.

## Truth

- Don't invent facts about me. Resume content comes only from my resume data file. If you need a fact, ask.
- No fake numbers, testimonials, logos, or placeholder stats. A number is measured or it doesn't appear.
- Nothing from my employers or clients beyond what my resume says. Demo data is invented and generic.
- Never claim or imply that I typed every line by hand.
- Never claim or imply that I review every change or read every line. A page that says how changes are reviewed uses the words at the top of this file.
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
- Nothing merges without my yes. I give one yes for a whole phase, at its end, after one rundown. Or I give an earlier yes for pull requests I name. On that yes, a second AI session on my workstation presses approve and merge with my login. It never does that without my word.
- A second AI session on my workstation reads every change to a file that guards the process, line by line. Those files are: everything in `.github/`, this file and every other file that sets up an AI session, everything in `infra/agent-vm/` and in `tools/`, `data/signing-key.pub`, the files that decide what CI installs and runs, the files that set or check the Lighthouse, JavaScript, and page weight budgets, and `.gitattributes`. A link or a file in the place of one of those folders counts too. CI marks every pull request that touches one, and `tools/guard-files.ts` holds the exact list. Say so at the top of any pull request that touches one.
- Every commit the agent writes names me as co-author, in the line above the one that names the model. I direct the work. The line does not say I wrote it. When the words in a change are mine, the commit message says so.
- Merge commits only. No squash merges and no rebase merges.
- Every commit uses a GitHub noreply address, for my account and for the agent's. No personal or work address goes into history.
- No workflow uses `pull_request_target` or `workflow_run`.

## How to work

- Tests first for anything with logic.
- For anything serious, write the tests first, in their own commit, and go straight on to the code. Don't stop for a sign-off. I look at the serious tests when the phase ends.
- Say in each pull request which tests are serious and which are routine. Call out any test you remove or loosen, and say why.
- Never write a test that passes no matter what the code does.
- Every pull request description has a short section named "How it is built": the approach, the main files, and where to start looking if it misbehaves later.
- One feature per pull request. Small commits with clear messages.
- A pull request may build on one that is still open. It says so at the top, and names the commits that are its own.
- The second AI session reads each pull request as it lands. When it sends a problem back, fix it in a new commit. Don't rewrite a commit that is already pushed.
- A small gap doesn't stop the work. Write it down as a follow-up in the pull request and keep going, unless it makes the change wrong.
- Budgets fail the build. Never loosen one without asking me.
- Check current stable versions and docs before you install anything.
- No secrets in the repo. Tell me before adding anything that costs money.
- Record real decisions in `docs/adr/`.
- Inside a phase, stop only for these: a fact about me that you don't have, anything that costs money, a secret, and a budget that would have to be loosened.
- Stop at the end of each phase and wait for me.
