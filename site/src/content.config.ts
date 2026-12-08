// The posts collection: one Markdown file for each timeline entry. The
// fields are in lib/post-schema.ts. lib/posts-folder.ts says which folder
// is read.

import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { postSchema } from "./lib/post-schema";
import { postsFolder } from "./lib/posts-folder";

const posts = defineCollection({
  loader: glob({ base: postsFolder(process.env), pattern: "**/*.md" }),
  schema: postSchema,
});

export const collections = { posts };
