// Runs the review gate on a range of commits.
//
//   node tools/check-review-gate.ts <from commit>..<to commit>
//
// It walks the main line from <from> to <to>, which is the first parent of
// each commit. For each commit it gathers the facts from git and from
// GitHub's API, and review-gate.ts judges them. It exits with 1 if any
// commit fails.
//
// GitHub allows 60 API calls an hour without a login, and each commit
// takes four. Set GITHUB_TOKEN to raise the limit. Every call only reads
// public data.

import { execFileSync } from "node:child_process";
import { judgeMerge, type MergeFacts, type Review } from "./review-gate.ts";

const rules = {
  owner: "jeremiahcarreon",
  agent: "agent-jeremiah",
  repo: "jeremiahcarreon.com",
  branch: "main",
};

const api = `https://api.github.com/repos/${rules.owner}/${rules.repo}`;

function git(...args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

/** The tree git gets by merging two commits itself, or null on a conflict. */
function mergedTree(first: string, second: string): string | null {
  try {
    return (
      git("merge-tree", "--write-tree", first, second).split("\n")[0] ?? null
    );
  } catch {
    return null;
  }
}

async function get(path: string): Promise<unknown> {
  const token = process.env.GITHUB_TOKEN;
  const response = await fetch(`${api}${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!response.ok) {
    throw new Error(`GitHub answered ${String(response.status)} for ${path}`);
  }
  return response.json();
}

/** Every item of a list that GitHub sends in pages of 100. */
async function getAll(path: string): Promise<unknown[]> {
  const items: unknown[] = [];
  for (let page = 1; ; page++) {
    const batch = await get(`${path}?per_page=100&page=${String(page)}`);
    if (!Array.isArray(batch)) throw new Error(`Expected a list from ${path}`);
    items.push(...(batch as unknown[]));
    if (batch.length < 100) return items;
  }
}

// GitHub's answers are read one field at a time. A missing field becomes
// an empty value, and the judge then refuses the commit.
type Json = Record<string, unknown>;
const object = (value: unknown): Json =>
  typeof value === "object" && value !== null ? (value as Json) : {};
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

async function factsFor(commit: string): Promise<MergeFacts> {
  const parents = git("rev-list", "--parents", "-n", "1", commit)
    .split(" ")
    .slice(1);
  const [first, second] = parents;
  const onGitHub = object(await get(`/commits/${commit}`));
  const verified =
    object(object(onGitHub.commit).verification).verified === true;

  const pulls = await getAll(`/commits/${commit}/pulls`);
  const found = pulls
    .map(object)
    .find((pull) => pull.merge_commit_sha === commit);

  let pull: MergeFacts["pull"] = null;
  if (found) {
    const number = Number(found.number);
    const base = object(found.base);
    const head = object(found.head);
    const commits = await getAll(`/pulls/${String(number)}/commits`);
    const reviews = await getAll(`/pulls/${String(number)}/reviews`);
    pull = {
      number,
      merged: text(found.merged_at) !== "",
      mergeCommit: text(found.merge_commit_sha),
      base: `${text(object(base.repo).full_name)}:${text(base.ref)}`,
      head: text(object(head.repo).full_name),
      headCommit: text(head.sha),
      author: text(object(found.user).login),
      commits: commits.map(object).map((item) => ({
        id: text(item.sha),
        verified: object(object(item.commit).verification).verified === true,
      })),
      reviews: reviews.map(object).map((item): Review => ({
        user: text(object(item.user).login),
        state: text(item.state),
        commit: text(item.commit_id),
        at: text(item.submitted_at),
      })),
    };
  }

  return {
    commit,
    parents,
    verified,
    tree: git("rev-parse", `${commit}^{tree}`),
    treeOfParentsMerged:
      first !== undefined && second !== undefined
        ? mergedTree(first, second)
        : null,
    pull,
  };
}

const range = process.argv[2] ?? "";
if (!/^[0-9a-f]{40}\.\.[0-9a-f]{40}$/.test(range)) {
  console.error("Give a range of two full commit IDs, like <from>..<to>.");
  process.exit(2);
}

const commits = git("rev-list", "--first-parent", "--reverse", range)
  .split("\n")
  .filter((line) => line !== "");
if (commits.length === 0) {
  console.error("There are no commits to check.");
  process.exit(1);
}

let failed = false;
for (const commit of commits) {
  const facts = await factsFor(commit);
  const problems = judgeMerge(facts, rules);
  if (problems.length === 0) {
    console.log(
      `PASS  ${commit.slice(0, 7)}  pull request ${String(facts.pull?.number)}, approved by ${rules.owner} on its last commit`,
    );
  } else {
    failed = true;
    for (const problem of problems) console.log(`FAIL  ${problem}`);
  }
}
console.log(
  failed
    ? "The review gate failed."
    : `Checked ${String(commits.length)} ${commits.length === 1 ? "commit" : "commits"} on the main line. Each is an approved pull request from the agent's fork.`,
);
process.exit(failed ? 1 : 0);
