# 46. Each job with a scene gets its own link preview picture

Status: proposed in the pull request for the LinkedIn previews. It replaces record 18.

## Context

I want to post this site on LinkedIn. When someone pastes a link, the card is the first thing anyone sees. Record 18 gave the whole site one picture: the old shipping label, at 1,200 by 630. The site is a monitor that plays jobs now, and the label look is gone.

LinkedIn's help page on sharing asks for a picture at least 1,200 by 627 pixels, at about 1.91 to 1, and no bigger than 5 MB.

## Decision

- Every picture is 1,200 by 627 pixels. The print stops, and writes nothing, if one is another size or over 5,000,000 bytes.
- The home page's picture shows the monitor with the robot at work, at step 4 with its four chips, and my name large, my roles, where I work, and my terms. Not the title card: my name is beside the monitor already, and the card is dimmed.
- A job with a scene gets its own picture: the monitor with that job's scene at the step that shows it best, the job's name large, and my name small. `SHOTS` in `site/src/lib/link-preview.ts` names those jobs and their steps.
- A job with no scene, and every other page, uses the home page's picture.
- Each picture is made in two photos. The first is of the screen on the real page, with its own script, stopped at the step by the player's own step button, with reduced motion so every move is done. The second is of a page under `/link-preview` that shows that photo in a drawn monitor. Both photos are served, so anyone can open the page and compare.
- The first photo is the only place the print lets a page's script run. What goes on paper and around the screen is still the page as it is built.

## What follows

- A new scene gets its picture with one line in `SHOTS`.
- The screen photo is the page as it is, so the picture changes when the scene changes. A test compares each picture with a fresh photo of its page.
- The print drives the player by its step buttons' names. If the player renames them, the print stops and says so.
- The pictures are not part of what a page loads, so they are outside the page's budgets. Each still has to stay under 150 KB.
- Other apps keep their own copy of a preview for a while. A new picture does not show up in them at once.
