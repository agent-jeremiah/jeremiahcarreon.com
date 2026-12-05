# 2. The agent has its own account and its own machine

Status: accepted in Phase 0.

Note, 4 December 2026: how I review changed. [Record 8](0008-how-i-review.md) has it. Where this record says I reviewed every change, or read a commit line by line, it describes how things stood when it was written.

Note, 4 December 2026: every commit the agent writes now names me as co-author. [Record 20](0020-the-agent-builds-a-phase-straight-through-and-i-approve-at-its-end.md) has it. Where this record says a commit names me when the words are mine, it describes how things stood when it was written.

## Context

The site says I reviewed every change. That only means something if the AI agent that writes the code could not have approved its own work.

An agent that runs on my workstation can reach my GitHub login. Then nobody outside could tell my approval from the agent's.

## Decision

- The agent has its own GitHub account, `agent-jeremiah`. That account has no access to this repo.
- The agent pushes to its own fork and opens pull requests from there. Its commits are signed with its own key.
- The agent runs in a virtual machine that holds no GitHub login of mine, no key of mine, and no personal file. A filter on the workstation keeps the machine away from my network.
- I approve every pull request from my own machine, and I merge it.

## What follows

- A fork, and not a collaborator seat. A collaborator on a personal repo can merge, and its approval would count on my pull requests.
- After my first commit, every change is an agent pull request that I approved. When I want a change, I ask for it in review. When the words in a change are mine, the commit names me as co-author.
- Each commit the agent writes ends with a co-author line that names the model.
- The scripts that build the machine run on my workstation with my rights. I run them only from a commit I have read line by line.

What the machine can and can't prove is in [agent-machine.md](../agent-machine.md).
