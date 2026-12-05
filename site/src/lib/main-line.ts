// Reads the main line of a repo's history from git: each commit from the
// one that is checked out back to the first, following first parents only.
// A merge's second parent is the branch that was merged in, and its
// commits are not on the main line.

import type { LineCommit } from "./history-info";

export interface MainLine {
  /** Newest first. */
  line: LineCommit[];
  /** True when the clone holds only part of the history. */
  shallow: boolean;
}

/** The main line of the repo in the given folder. */
export function readMainLine(folder: string): MainLine {
  return {
    line: [{ id: "", parents: [], subject: `Not written yet: ${folder}` }],
    shallow: folder !== "",
  };
}
