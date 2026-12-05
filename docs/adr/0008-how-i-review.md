# 8. I approve every change, and I review the tests in detail

Status: accepted on 4 December 2026.

Note, 4 December 2026: the list of files that guard the process grew, and CI now marks a pull request that touches one. [Record 19](0019-ci-marks-every-pull-request-that-touches-a-guard-file.md) has it. Where this record lists those files, it describes how things stood when it was written.

Note, 4 December 2026: the agent no longer stops for a sign-off on tests, and I approve a phase at its end, or pull requests I name before then. [Record 20](0020-the-agent-builds-a-phase-straight-through-and-i-approve-at-its-end.md) has it. Where this record says the agent stops, or that the second session does not approve, record 20 says what really happens.

## Context

The first docs in this repo said I review every change. On 4 December 2026 I changed how I review, and the repo has to say what really happens.

Tests are where a change says what correct means. A test that was deleted, weakened, or written so that it passes no matter what can hide a fault.

## Decision

- I set the direction and approve every change. I review the tests in detail, because they define what correct means. For the rest, a second AI session reads each diff and gives me a summary before I approve.
- For anything serious, the agent writes the tests, pushes them, and stops. I sign off on the tests, and then it writes the code.
- Each pull request says which tests are serious and which are routine. It calls out any test it removes or loosens, with the reason.
- The second session reads the files that guard the process line by line: the workflows, `CLAUDE.md`, the scripts in `infra/agent-vm/`, and the repo rules.
- Each pull request description has a section named "How it is built": the approach, the main files, and where to start looking if it misbehaves later. I read it to keep a map of the system.

## What follows

- The wall stays where it was. I approve every pull request, and the agent can't. Records 2 and 3 still hold.
- What a visitor can check is the same as before: who opened each pull request, who approved it, and on which commit. The review gate checks exactly that.
- No page says I review every change or read every line. A page that says how changes are reviewed uses the words above.
- The second session runs on my workstation, not in the agent's machine. It reads and reports. It does not approve.
