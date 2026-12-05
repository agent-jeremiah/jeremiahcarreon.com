# 14. How the budgets are measured

Status: accepted with pull requests 15 and 21.

## Context

The brief sets budgets that fail the build: Lighthouse scores, 30 KB of JavaScript, and 200 KB for the whole home page. A budget is only as good as the way it is measured.

## Decision

- **Page weight.** A real browser loads the built home page, and a test records every file it asks for before any click. Text is counted after gzip. Fonts and images are counted as they are. A KB is 1,000 bytes.
- **Lighthouse.** It runs five times as a desktop and five times as a phone, and the median is gated. Desktop must score 100 in every category. A phone must score 95 or better for performance, and 100 in the rest.
- Lighthouse uses the same browser the tests install. Reports stay on the machine. Nothing is uploaded.

## What follows

- The test server sends files as they are, so the test does the compressing. The live site may compress harder, so the real numbers can only be smaller.
- Each CI run prints the list of files with their sizes, and all ten Lighthouse scores. The numbers are in the log.
- Only the home page has budgets. The 404 page can't score 100 for search, by design, because it asks not to be listed.
- Lighthouse adds about 100 seconds to each CI run.
- A budget can be tightened. It is never loosened without my say.
