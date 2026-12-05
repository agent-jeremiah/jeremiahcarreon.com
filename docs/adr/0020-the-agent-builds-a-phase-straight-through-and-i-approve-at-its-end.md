# 20. The agent builds a phase straight through, and I approve at its end

Status: accepted with pull request 37.

## Context

Record 8 set how I review. For anything serious the agent pushed the tests and stopped, I signed off, and then it wrote the code. Each pull request waited for my approval before the next piece of work could build on it.

On 4 December 2026 I decided that was too slow.

## Decision

- The agent builds each phase straight through. For anything serious it still writes the tests first, in their own commit. It does not stop for a sign-off.
- Nothing merges without my yes. By default a pull request waits for the end of its phase. The agent keeps opening pull requests as it goes, one feature each. One may build on another that is still open.
- A second AI session on my workstation reads each pull request as it lands and sends problems back to the agent. The agent fixes them in new commits.
- At the end of the phase I get one rundown from that session, and I give one yes for the whole phase. I look at the serious tests then.
- I can also give an earlier yes for pull requests I name. Pull request 34 merged that way, while Phase 1 was still being built.
- The decision to approve is mine. The session presses approve and merge with my login, and only on my word. Until now that word was for one named pull request at a time. From now on it is for a whole phase, or for the pull requests I name before the phase ends.
- Inside a phase the agent stops only for a fact about me that it doesn't have, for anything that costs money, for a secret, and before it loosens a budget.
- Every commit the agent writes names me as co-author, because I direct the work. The line does not say I wrote it. When the words in a change are mine, the commit message says so.

## What follows

- Record 8 says of the second session: "It reads and reports. It does not approve." The decision was mine then, and it is mine now. The session has pressed the buttons with my login, on my word. This record says so plainly.
- Two sentences in the README stay as they are: "I approve every change before it merges" and "I review the tests in detail". They hold as long as nothing merges before my yes, and as long as I look at the serious tests in each rundown.
- What a visitor can check is the same as before: who opened each pull request, which account approved it, and on which commit. The record can't show who pressed the button, or what I read.
- A co-author line with my name no longer shows that the words are mine. Commits from before this record keep the old meaning.
- Problems go back to the agent through the second session, not through a review on GitHub. So far the only reviews on GitHub are approvals. The count of changes sent back that is planned for `/how-this-was-built` needs a public source, or it does not appear.
- The agent still never approves or merges its own work, and it still has no access to this repo. Records 2 and 3 hold.
