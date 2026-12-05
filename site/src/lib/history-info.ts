// What the repo's own history says about how the site was built: which
// pull requests from the agent's account have merged, and which commit
// was the first. Each fact is read from git when the site is built. A
// history that can't be trusted stops the build. A history that is cut
// short is not known, and the page then shows no count.

/** One commit on the main line, as `git log --first-parent` gives it. */
export interface LineCommit {
  id: string;
  /** The IDs of its parents. A merge has two. The first commit has none. */
  parents: string[];
  /** The first line of its message. */
  subject: string;
}

export interface HistoryInput {
  /** The main line from the built commit back to the start, newest first. */
  line: LineCommit[];
  /** True when the clone holds only part of the history. */
  shallow: boolean;
  /** The agent's account on GitHub. */
  agent: string;
  /** The address of this site's repo on GitHub. */
  repo: string;
}

export interface MergedRequest {
  number: number;
  branch: string;
  /** The merge commit. */
  commit: string;
  url: string;
}

export interface History {
  /** Every merged pull request from the agent's account, oldest first. */
  merged: MergedRequest[];
  /** GitHub's own list of them. */
  listUrl: string;
  /** The commit the main line starts from. */
  first: { commit: string; url: string };
}

// The whole subject line that GitHub's merge button writes: the pull
// request's number, then the account and the branch it came from.
const MERGE = /^Merge pull request #([1-9][0-9]*) from ([^/\s]+)\/(\S+)$/;

/** Turns the main line into the facts the page prints. */
export function describeHistory(input: HistoryInput): History | undefined {
  const { line, agent, repo } = input;
  if (line.length === 0) throw new Error("The main line holds no commits.");
  for (const commit of line) {
    if (!/^[0-9a-f]{40}$/.test(commit.id)) {
      throw new Error("A commit ID on the main line is not 40 hex characters.");
    }
  }
  const roots = line.filter((commit) => commit.parents.length === 0);
  if (roots.length > 1) {
    throw new Error("The main line holds more than one commit with no parent.");
  }
  // The line has to reach back to the first commit. A shallow clone stops
  // short of it, and a count from part of the history would be too low.
  const last = line[line.length - 1];
  if (input.shallow || last.parents.length > 0) return undefined;

  const merged: MergedRequest[] = [];
  const seen = new Set<number>();
  // Git gives the line newest first. The page counts from the oldest.
  for (const commit of [...line].reverse()) {
    if (commit.parents.length !== 2) continue;
    const found = MERGE.exec(commit.subject);
    if (found === null || found[2] !== agent) continue;
    const number = Number(found[1]);
    if (seen.has(number)) {
      throw new Error(
        `Pull request ${String(number)} is merged twice on the main line.`,
      );
    }
    seen.add(number);
    merged.push({
      number,
      branch: found[3],
      commit: commit.id,
      url: `${repo}/pull/${String(number)}`,
    });
  }
  return {
    merged,
    listUrl: `${repo}/pulls?q=is%3Apr+is%3Amerged+author%3A${encodeURIComponent(agent)}`,
    first: { commit: last.id, url: `${repo}/commit/${last.id}` },
  };
}
