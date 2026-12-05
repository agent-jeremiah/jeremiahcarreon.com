// The release that holds a commit's package, and the commits the review
// gate asks about before a deploy.
//
// The deploy workflow publishes each commit's package as a release, under
// a tag named for the commit. It does that only after the gate and every
// check have passed. So a commit with such a tag is one the gate has
// passed, along with every commit before it.
//
// Before a deploy, the gate asks about every commit on the main line that
// came after the last one with a package. A merge whose own run failed,
// or was dropped because a newer merge was waiting, is asked about by the
// next run. Otherwise it would go live with the next merge and never be
// asked about.

const TAG_START = "site-";
const FULL_COMMIT = /^[0-9a-f]{40}$/;

function mustBeACommit(commit: string): void {
  if (!FULL_COMMIT.test(commit)) {
    throw new Error("That is not a full commit ID.");
  }
}

/** The tag of the release that holds the package for a commit. */
export function tagFor(commit: string): string {
  mustBeACommit(commit);
  return `${TAG_START}${commit}`;
}

/**
 * The newest commit before the first one in the line that has a package.
 *
 * The line is the main line, newest first. The tags map each tag's name to
 * the commit it points at. A tag counts only if it has the name the deploy
 * workflow gives it and points at the commit it names.
 */
export function lastPackaged(
  line: readonly string[],
  tags: ReadonlyMap<string, string>,
): string | null {
  // The first commit in the line is the one about to be deployed. A second
  // run for it must start where the first run did.
  for (const commit of line.slice(1)) {
    if (tags.get(tagFor(commit)) === commit) return commit;
  }
  return null;
}

export interface GateRange {
  /** The commits to ask about, as git writes a range: <from>..<to>. */
  range: string;
  /** One sentence that says where the range starts, and why. */
  why: string;
}

/**
 * The commits the review gate asks about.
 *
 * "unpackaged" is for a deploy: every commit after the last one with a
 * package. "all" is for a run by hand: every commit after the first one.
 */
export function gateRange(
  line: readonly string[],
  tags: ReadonlyMap<string, string>,
  which: "unpackaged" | "all",
): GateRange {
  const newest = line[0];
  const first = line.at(-1);
  if (newest === undefined || first === undefined) {
    throw new Error("There are no commits.");
  }
  for (const commit of line) mustBeACommit(commit);

  const everything = "The gate asks about every commit after the first one.";
  if (which === "all") {
    return { range: `${first}..${newest}`, why: everything };
  }

  const last = lastPackaged(line, tags);
  if (last === null) {
    return {
      range: `${first}..${newest}`,
      why: `No commit has a package yet. ${everything}`,
    };
  }
  const after = line.indexOf(last);
  return {
    range: `${last}..${newest}`,
    why: `The last commit with a package is ${last.slice(0, 7)}. The gate asks about the ${String(after)} ${after === 1 ? "commit" : "commits"} after it.`,
  };
}
