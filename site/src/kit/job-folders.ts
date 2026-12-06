// The job folders' jobs, and nothing else. Each job drawn from the kit
// lives in its own folder, src/jobs/<id>/, and the build finds its job.ts
// here by itself. Decision record 48 says why.
//
// This file stays apart from folders.ts, which also finds each folder's
// still. The MCP server's build bundles the scene format from this file,
// and a server has no use for a picture. Decision record 50.

import type { KitJob } from "./script";

const found = import.meta.glob<KitJob>("../jobs/*/job.ts", {
  eager: true,
  import: "default",
});

/** A folder's name, from the path the build gives for a file in it. */
const nameOf = (path: string) => path.split("/").at(-2) ?? "";

/** Every job folder's job, in the order of the folders' names. */
export const FOLDERS: readonly KitJob[] = Object.keys(found)
  .sort()
  .map((path) => {
    const job = found[path];
    const folder = nameOf(path);
    if (job.id !== folder) {
      throw new Error(
        `The job in src/jobs/${folder} says its id is ${job.id}.`,
      );
    }
    return job;
  });

/** A job folder's job, by its id. */
export const folderOf = (id: string): KitJob | undefined =>
  FOLDERS.find((job) => job.id === id);
