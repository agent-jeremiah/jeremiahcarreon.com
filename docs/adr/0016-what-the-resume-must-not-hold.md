# 16. What the resume must not hold, and the scans that check

Status: accepted with pull request 27.

## Context

My own resume file holds a phone number and a personal email address. The public copy must not. On 4 December 2026 I decided that my city may appear on the resume, as it does on my own copy.

## Decision

- The resume holds no phone number, no email address but `me@jeremiahcarreon.com`, no street address, and no postal code.
- My city appears in the resume's formats and nowhere else. The home page, the short version, and the text card say "Southern California".
- Two tests check this. The first reads the data file and refuses each of those four things, as a field or inside any sentence. The second reads every text file of the built site, the way a visitor could.
- The two tests keep separate copies of their patterns, so one edit can't weaken both.

## What follows

- The tests know general shapes only: ten digits grouped like a phone number, a number and a street word, a postal code after a state. No test can name my real phone number, because the test would then publish it. A value in a shape the tests don't know would get past them.
- So the agent keeps a third check on its own machine. It builds its patterns from my own file and searches every commit and every built file before it pushes. That check is not in CI, and nothing in the repo proves it ran.
- A report never repeats what it found. It says what kind of thing it is, and where.
- The widest phone pattern takes any ten or eleven digits in a row. A CI run number looks like that, so this pattern reads the resume's own files only. The build receipt prints a run number, so it stays off the resume page.
- When the PDF arrives, the same scan must read it too: its text, and its document properties such as author, title, and creator.
