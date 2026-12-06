# 52. The failure plan comes from a catalog backed by the sample

Status: proposed with the pull request that adds it. If another pull request takes number 52 first, this one moves to the next free number.

## Context

Direction/16 makes the talk on `/create` plan for failure: "specific questions to plan for any failure within the implementation and edge cases", for a visitor who isn't technical. The model must not decide what to ask. The questions come from the server.

## Decision

- **The questions come from a catalog in the MCP server,** `mcp/src/catalog.ts`. For each kind of step, an entry holds:
  - the question in plain words
  - two or three answers, one recommended and why
  - the trouble each answer adds to the script, and how it ends
  - the code in the Laravel sample that does it
  - the test in the sample that proves it
- **Every entry is backed by the sample.** A test reads each file and test name an entry names. An entry with no code behind it doesn't ship. It waits in the agent's notes until the sample has code and tests for it. The project manager set this as the standard for every entry from here on.
- **The plan is worked out from the script on every call.** Each step is read for what its station is: where the work starts, a system, the agent, a person, or a way out. That decides which entries apply. A question is asked only where it applies, and the count the chat says is the server's own.
- **Three tools run the plan, and keep nothing:** `next_question`, `answer_question`, and `answer_rest`. The script and the answers ride with each call. The plan's troubles have ids that start with `fp-`. A step taken out takes its plan troubles with it. The visitor's own troubles are never touched.
- **A tap is applied by the chat Worker itself,** with a real tool call that shows on the tape. A typed answer goes through the model, which picks the closest answer and keeps the visitor's words as a note. A tap needs no model, so it's exact and free.
- **No trade words.** A test holds every question, answer, reason, and caption against a list of words a visitor who isn't technical may not know.

## What follows

- Slices 1c and 1d add entries, each with code and tests in the sample first, in the order the project manager set in direction/19.
- Taking something back, and money or stock, wait for a second sample, with the starting points.

## What it can't do

- The troubles are drawn with shared verbs. In a job's own kit, a shared verb at that kit's station plays, but may look plain.
- The questions are fixed wording with the visitor's station names filled in. The model puts them in the visitor's words in the chat, and the tap buttons show the catalog's own wording.
