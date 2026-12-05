# The data files

This folder holds two files: my resume as data, and my public signing key. Most of this note is about the resume. The key has its own part at the end.

`resume.json` is the one file every resume format is built from: the page at `/resume`, the plain text at `/resume.txt`, and the copy at `/resume.json`. The copy at `/resume.json` is this file, byte for byte.

Its wording comes from my own resume file. That file is not in this repo. If the two ever disagree, my file wins, and this one gets fixed. There is one exception, and it is named below.

## The format

It follows [JSON Resume](https://jsonresume.org/schema), an open format for resumes. A test in CI checks it against the official schema.

Three things go a little past the plain format, each in a way its spec allows:

- **Bold lead-ins.** A highlight may mark its opening words in bold with a pair of double stars. The spec allows that much Markdown. No other markup is used.
- **Projects under a job.** Each project names the job it belongs to in `entity`. The page lists it under that job.
- **Two custom fields**, under `custom` and this site's name. `availability` holds the note next to my location. `note` holds the note at the end of one skill group.

## What must never go in

- A phone number.
- Any email address but `me@jeremiahcarreon.com`.
- A street address or a postal code.

My city is in this file, as it is on my own copy. It shows in the three resume formats and nowhere else on the site. The home page, the short version, and the text card say "Southern California".

Two tests hold this. The first reads this file and refuses each of the three, as a field or inside any sentence. Its rules are in `tools/resume-data.ts`. The second scans every text file of the built site for the same shapes, and checks that no file but the resume names the city. It is `site/tests/privacy.spec.ts`.

Both tests know general shapes only. Neither can name my real phone number, because the test would then publish it. A value in a shape they don't know would get past them.

## One name left out on purpose

The database security audit entry does not name its client. My own file does. I decided on 4 December 2026 that the public copy leaves the name out. So on this one point the two files differ, and this one is right. Don't put the name back.

No test can check this, because the test would have to hold the name.

## How to change it

1. Edit `resume.json`.
2. Run `pnpm run format`, so the layout stays the same and a change shows up as a small diff.
3. Run `pnpm run test`. It reports each problem by where it is in the file.
4. If the text needs a character the site's font doesn't hold, the test names it. Add it to the list in `tools/subset-fonts.sh` and run that script.

## The other file: my public signing key

`signing-key.pub` is the public half of the key I sign my commits with. I signed the statement at `/proof.txt` with it too. It is a public key, so it is safe to publish. The agent has never had the private half.

The copy here is not trusted on its own. On every pull request, CI asks GitHub whether it lists this key as a signing key on my account. The check fails unless GitHub says yes. Its rules are in `tools/signing-key.ts`, and decision record 17 says why it exists.

Don't edit this file by hand. If I ever replace my signing key, the new public key is copied from GitHub's list for my account, and I sign the statement again with the new key. Both changes go in one pull request. Until that one arrives, CI fails on every pull request, and that is on purpose.
