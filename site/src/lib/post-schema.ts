// The fields of one timeline entry. Astro checks every entry against this
// when it builds, and a missing or blank field stops the build.

import { z } from "astro/zod";

const text = z.string().trim().min(1);

export const postSchema = z.object({
  /** Shown on the timeline and the post. */
  title: text,
  /** A real date. It only sorts the entry, and is never shown. */
  date: z.coerce.date(),
  /** The label a reader sees, such as "Summer 1998". */
  when: text,
  /** One or two sentences, for the timeline, the buttons, the feed, and the page description. */
  summary: text,
  /** Groups a run of entries, such as a long project. */
  chapter: text.optional(),
  /** A draft is never built, listed, or linked. */
  draft: z.boolean().default(false),
  /**
   * A post that waits for its final yes. It is built and shown like any
   * other, but search engines are asked not to keep it, and the sitemap
   * and the feed leave it out. A reader sees no sign of it.
   */
  review: z.boolean().default(false),
});

export type PostData = z.infer<typeof postSchema>;
