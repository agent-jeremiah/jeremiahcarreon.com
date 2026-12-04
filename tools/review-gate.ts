export interface Review {
  user: string;
  state: string;
  commit: string;
  at: string;
}

export interface MergeFacts {
  commit: string;
  parents: string[];
  verified: boolean;
  tree: string;
  treeOfParentsMerged: string | null;
  pull: {
    number: number;
    merged: boolean;
    mergeCommit: string;
    base: string;
    head: string;
    headCommit: string;
    author: string;
    commits: { id: string; verified: boolean }[];
    reviews: Review[];
  } | null;
}

export interface GateRules {
  owner: string;
  agent: string;
  repo: string;
  branch: string;
}

/** Lists what is wrong with one commit on the main line. Empty means nothing. */
export function judgeMerge(facts: MergeFacts, rules: GateRules): string[] {
  void facts;
  void rules;
  return ["Not written yet."];
}
