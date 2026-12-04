// The review gate. It asks four questions about one commit on the main
// line of the main branch. docs/architecture.md says why each one matters.
//
// This file only judges. check-review-gate.ts gathers the facts.

export interface Review {
  user: string;
  /** APPROVED, CHANGES_REQUESTED, DISMISSED, or COMMENTED. */
  state: string;
  /** The commit the review was made on. */
  commit: string;
  /** When it was submitted, as an ISO date. */
  at: string;
}

export interface MergeFacts {
  commit: string;
  parents: string[];
  /** GitHub's verdict on the commit's signature. */
  verified: boolean;
  /** The commit's files, as a git tree ID. */
  tree: string;
  /** The tree git gets by merging the two parents itself. Null on a conflict. */
  treeOfParentsMerged: string | null;
  /** The merged pull request that has this commit as its merge commit. */
  pull: {
    number: number;
    merged: boolean;
    mergeCommit: string;
    /** The repo and branch it was made against, as owner/repo:branch. */
    base: string;
    /** The repo it came from, as owner/repo. */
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

// A comment is not a verdict. The other three states are.
const VERDICTS = new Set(["APPROVED", "CHANGES_REQUESTED", "DISMISSED"]);

/** The owner's last verdict on a pull request, or nothing. */
function lastVerdict(reviews: Review[], owner: string): Review | undefined {
  return reviews
    .filter((review) => review.user === owner && VERDICTS.has(review.state))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .at(-1);
}

/** Lists what is wrong with one commit on the main line. Empty means nothing. */
export function judgeMerge(facts: MergeFacts, rules: GateRules): string[] {
  const name = `Commit ${facts.commit.slice(0, 7)}`;
  const problems: string[] = [];
  const say = (problem: string) => problems.push(`${name}: ${problem}`);

  // Question 1. Is it the merge of a pull request from the agent's fork?
  if (facts.parents.length < 2) {
    say("it is not a merge commit.");
    return problems;
  }
  if (facts.parents.length !== 2) {
    say("it is not a merge of exactly two commits.");
  }
  const pull = facts.pull;
  if (pull === null) {
    say("no merged pull request has it as its merge commit.");
    return problems;
  }
  const number = String(pull.number);
  if (!pull.merged) say(`pull request ${number} is not merged.`);
  if (pull.mergeCommit !== facts.commit) {
    say(`it is not the merge commit of pull request ${number}.`);
  }
  if (pull.base !== `${rules.owner}/${rules.repo}:${rules.branch}`) {
    say(
      `pull request ${number} was not made against ${rules.branch} in this repo.`,
    );
  }
  if (pull.head !== `${rules.agent}/${rules.repo}`) {
    say(`pull request ${number} does not come from the agent's fork.`);
  }
  if (pull.author !== rules.agent) {
    say(`pull request ${number} was not opened by the agent.`);
  }
  if (facts.parents[1] !== pull.headCommit) {
    say(`it does not merge the last commit of pull request ${number}.`);
  }

  // Question 2. Did the owner approve the pull request's last commit?
  const verdict = lastVerdict(pull.reviews, rules.owner);
  if (verdict?.state !== "APPROVED" || verdict.commit !== pull.headCommit) {
    say(
      `the owner's approval is not on the last commit of pull request ${number}.`,
    );
  }

  // Question 3. Is every commit signed and verified?
  if (!facts.verified) say("it is not signed and verified.");
  if (pull.commits.length === 0) {
    say(`pull request ${number} lists no commits.`);
  } else if (pull.commits.at(-1)?.id !== pull.headCommit) {
    say(
      `the commits listed for pull request ${number} do not end at its last commit.`,
    );
  }
  for (const commit of pull.commits) {
    if (!commit.verified) {
      say(
        `commit ${commit.id.slice(0, 7)} in pull request ${number} is not signed and verified.`,
      );
    }
  }

  // Question 4. Does the merge add nothing of its own?
  if (facts.treeOfParentsMerged !== facts.tree) {
    say("its files are not exactly the merge of its two parents.");
  }

  return problems;
}
