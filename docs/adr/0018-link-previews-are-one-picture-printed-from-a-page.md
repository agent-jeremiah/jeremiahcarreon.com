# 18. Link previews are one picture, printed from a page on the site

Status: accepted with pull request 32. Replaced by record 46.

## Context

The brief asks for link previews that look right in LinkedIn, Slack, and email. An app that shows a preview reads a title, a description, and a picture from the page. It runs no script. The architecture note says the test browser prints the preview pictures.

## Decision

- Every page in the sitemap offers a preview: its own title and description, its one true address, and one picture for the whole site. A page that asks not to be listed offers none.
- The picture is 1,200 by 630 pixels. It is the label in black on white: my name, where I am, my roles, the terms, and the site's address. Every word comes from the same file as the home page's label.
- The picture is a photo of a real page, `/link-preview`. Anyone can open that page and compare the two. The page is not in the sitemap, and it asks search engines not to list it.
- `pnpm run print` takes the photo after the build, with the same browser the tests use. CI runs it before the browser tests. The picture is not kept in the repo.
- The print stops, and writes nothing, if a typeface did not load or if the page asked for a file the built site does not hold.

## What follows

- The picture can't go stale. It is drawn again on every build, from the page as it is.
- A test compares the picture with a fresh photo of the page. Another fails if any text on the page runs out of its zone, so a longer role can't quietly be cut off.
- The build alone does not make the picture. A deploy has to run the print step too. The browser tests fail when the picture is missing.
- The picture is not in the repo, so it does not show in a pull request. To see it, run the build and the print, or open `/link-preview` in a window 1,200 pixels wide.
- Other apps keep their own copy of a preview for a while. A new picture does not show up in them at once.
- The site has one more public page than the brief lists.
- The resume PDF can be printed by the same script when it comes.
