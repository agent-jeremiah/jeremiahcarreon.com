# Timeline fixtures

Fake entries for the timeline tests. None of them is about anyone. They
are built only when a test sets `TIMELINE_FIXTURES` to the name of one of
these folders, and then only into a folder of the test's own. The real
site reads `src/content/posts` and nothing here. A browser test checks
that no fixture reaches the built site.

- `good`: posts, a marker, a draft, two posts on the same day, a gap of
  years, two chapters, a code block, and the three kinds of media.
- `no-summary`: one entry with no summary. Its build must fail.
- `review`: two posts, the later one marked `review: true`.
