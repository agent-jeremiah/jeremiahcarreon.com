export interface Commit {
  id: string;
  author: string;
  committer: string;
  message: string;
}

/** Turns the output of the git log call in check-commit-addresses.ts into commits. */
export function parseLog(output: string): Commit[] {
  void output;
  throw new Error("Not written yet.");
}

/** Lists every address in these commits that breaks the rule. */
export function checkCommits(commits: Commit[]): string[] {
  void commits;
  return ["Not written yet."];
}
