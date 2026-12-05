# 15. One resume file, in the JSON Resume format

Status: accepted with pull request 27.

## Context

The brief asks for one data file and four outputs: a page, a PDF, plain text, and JSON. The public resume has to match my own resume file. If the two ever disagree, my file wins.

## Decision

- `data/resume.json` is the one source. It follows JSON Resume, an open format, so `/resume.json` is that file as it is, byte for byte.
- The official JSON Resume package checks the file in the tests. Whether the file is valid does not rest on our own code.
- Three things go a little past the plain format, each in a way its spec allows. A highlight may open with bold words, marked by double stars. A project names the job it belongs to. Two custom fields hold the note next to my location and the note on one skill group.
- The page and the plain text are drawn from the file when the site is built. No code runs when a visitor asks for either.
- Dates read "Mar 2025 to present", with no dash. Plain text is 72 characters wide, like the text card.

## What follows

- A change to the resume is a change to one file, and every format follows.
- A file the formats can't be drawn from stops the build. The message names the place in the file.
- The words were compared with my own file by a script, in both directions. My file is not in the repo, so CI can't repeat that. The agent has to run it again whenever the data file changes. It should find one difference, the client's name that record 16 leaves out.
- My resume uses the em dash, and the page puts a bullet between a project's role and its note. Both were added to the site's font. A test fails if the resume ever uses a character the font lacks.
- The PDF is not built yet. It comes in its own pull request.

Note, 5 December 2026: the PDF is built. Record 25 says how.
