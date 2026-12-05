// The release that holds a commit's package, and the commits the review
// gate asks about before a deploy.
//
// Not written yet. The tests in releases.test.ts and gate-range.test.ts
// say what it must do.

/** The tag of the release that holds the package for a commit. Not written yet. */
export function tagFor(commit: string): string {
  return `Not written yet (${commit}).`;
}

/**
 * The newest commit before the first one in the line that has a package.
 *
 * The line is the main line, newest first. The tags map each tag's name to
 * the commit it points at. Not written yet.
 */
export function lastPackaged(
  line: readonly string[],
  tags: ReadonlyMap<string, string>,
): string | null {
  return `Not written yet (${String(line.length)}, ${String(tags.size)}).`;
}

export interface GateRange {
  /** The commits to ask about, as git writes a range: <from>..<to>. */
  range: string;
  /** One sentence that says where the range starts, and why. */
  why: string;
}

/** The commits the review gate asks about. Not written yet. */
export function gateRange(
  line: readonly string[],
  tags: ReadonlyMap<string, string>,
  which: "unpackaged" | "all",
): GateRange {
  return {
    range: `Not written yet (${String(line.length)}, ${String(tags.size)}).`,
    why: `Not written yet (${which}).`,
  };
}
