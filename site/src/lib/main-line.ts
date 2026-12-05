// Reads the main line of a repo's history from git: each commit from the
// one that is checked out back to the first, following first parents only.
// A merge's second parent is the branch that was merged in, and its
// commits are not on the main line.

import { execFileSync } from "node:child_process";
import type { LineCommit } from "./history-info";

export interface MainLine {
  /** Newest first. */
  line: LineCommit[];
  /** True when the clone holds only part of the history. */
  shallow: boolean;
}

// Between a commit's ID, its parents, and its subject. Git ends each
// commit's record with a zero byte, so a subject may hold anything else.
const FIELD = "\u001f";

/** The main line of the repo in the given folder. */
export function readMainLine(folder: string): MainLine {
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: folder,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  const line = git(
    "log",
    "--first-parent",
    "-z",
    `--format=%H${FIELD}%P${FIELD}%s`,
    "HEAD",
  )
    .split("\0")
    .filter((record) => record !== "")
    .map((record) => {
      const [id = "", parents = "", ...subject] = record.split(FIELD);
      return {
        id,
        parents: parents === "" ? [] : parents.split(" "),
        subject: subject.join(FIELD),
      };
    });
  return {
    line,
    shallow: git("rev-parse", "--is-shallow-repository").trim() === "true",
  };
}
