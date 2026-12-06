// The job folders. Each job drawn from the kit lives in its own folder,
// src/jobs/<id>/, and the build finds it here by itself. So a job's pull
// request touches no shared file, and dropping a job means deleting its
// folder. Decision record 48 says why.
//
// The jobs themselves are found in job-folders.ts, which the MCP server's
// build reads too. This file adds each folder's still.
//
// This list is for the build and the tests. The browser finds a job's
// script on its own page only, in scripts/kit-stage.ts. The browser tests
// find the folders with Node, in tests/folders.ts.

export { FOLDERS, folderOf } from "./job-folders";

const stills = import.meta.glob<string>("../jobs/*/still.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

/** Where a job folder's still is served, for its folder in the cabinet. */
export const stillOf = (id: string): string | undefined => {
  const path = `../jobs/${id}/still.webp`;
  return Object.hasOwn(stills, path) ? stills[path] : undefined;
};
