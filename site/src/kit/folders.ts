// The job folders. Each job drawn from the kit lives in its own folder,
// src/jobs/<id>/, and the build finds it here by itself. So a job's pull
// request touches no shared file, and dropping a job means deleting its
// folder. Decision record 48 says why.
//
// This list is for the build and the tests. The browser finds a job's
// script on its own page only, in scripts/kit-stage.ts. The browser tests
// find the folders with Node, in tests/folders.ts.

import type { KitJob } from "./script";

const found = import.meta.glob<KitJob>("../jobs/*/job.ts", {
  eager: true,
  import: "default",
});

const stills = import.meta.glob<string>("../jobs/*/still.webp", {
  eager: true,
  query: "?url",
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

/** Where a job folder's still is served, for its folder in the cabinet. */
export const stillOf = (id: string): string | undefined => {
  const path = `../jobs/${id}/still.webp`;
  return Object.hasOwn(stills, path) ? stills[path] : undefined;
};
