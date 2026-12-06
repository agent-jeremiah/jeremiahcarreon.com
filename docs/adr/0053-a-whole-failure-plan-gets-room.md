# 53. A whole failure plan gets room

Status: proposed with the pull request that adds it. If another pull request takes number 53 first, this one moves to the next free number.

## Context

Records 50 and 52 set a script's limits for one sketch: 24 troubles, and 12 KB for a script carried in a link. Direction/16 then put no cap on the failure plan's questions, and each answer adds a trouble. With the entries of slices 1c and 1d, prior authorization's own workflow has 25 questions and 30 troubles. A visitor's workflow with eight stations could need more.

## Decision

- **A script may hold 64 troubles,** up from 24.
- **A link may carry a script of 32 KB,** up from 12 KB. The part after the `#` never reaches a server, and a browser takes a link far longer than this.
- **The MCP server reads a body of 64 KB,** up from 32 KB, so a call can carry the largest script and its changes.
- **The chat and the server take 64 answers,** up from 40.
- **A script says when its work starts by itself,** in an optional `timer` of plain words, such as "Every Monday at 9". The plan asks about timed runs only when it's there.

Each limit was loosened on purpose, and its test says why. The plan itself is not capped. The count the chat says is still the server's own.

## What follows

- With today's catalog, the largest whole plan among the site's jobs and the recorded talks is about 10 KB.
- A later slice could draw a plan's troubles more compactly, if links grow near the limit.
