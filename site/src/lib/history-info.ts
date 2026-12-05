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

/** Turns the main line into the facts the page prints. */
export function describeHistory(input: HistoryInput): History | undefined {
  return {
    merged: [{ number: 0, branch: "Not written yet", commit: "", url: "" }],
    listUrl: `Not written yet: ${input.repo} ${input.agent}`,
    first: {
      commit: `Not written yet: ${String(input.line.length)}`,
      url: `Not written yet: ${String(input.shallow)}`,
    },
  };
}
