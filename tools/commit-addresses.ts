export interface Commit {
  id: string;
  author: string;
  committer: string;
  message: string;
}

// A GitHub account's noreply address: an optional account number and a
// plus sign, then the login. Lowercase domain only, as GitHub writes it.
const ACCOUNT_NOREPLY = /^(\d+\+)?[A-Za-z0-9-]+@users\.noreply\.github\.com$/;

// GitHub commits a merge made with the button under this address.
const GITHUB_ITSELF = "noreply@github.com";

// The co-author line that names the model uses this address.
const MODEL = "noreply@anthropic.com";

const CO_AUTHOR_LINE = /^\s*co-authored-by:(.*)$/i;
const NAME_AND_ADDRESS = /^[^<>]*<([^<>\s]*)>\s*$/;

/** Turns the output of the git log call in check-commit-addresses.ts into commits. */
export function parseLog(output: string): Commit[] {
  const commits: Commit[] = [];
  for (const record of output.split("\x01")) {
    if (record.trim() === "") continue;
    const fields = record.replace(/^\n/, "").split("\0");
    const [id, author, committer, message, rest] = fields;
    if (
      id === undefined ||
      author === undefined ||
      committer === undefined ||
      message === undefined ||
      rest !== "" ||
      fields.length !== 5 ||
      !/^[0-9a-f]{40}$/.test(id)
    ) {
      throw new Error("The output of git log is not in the expected shape.");
    }
    commits.push({ id, author, committer, message });
  }
  return commits;
}

function checkCommit(commit: Commit): string[] {
  const problems: string[] = [];
  const name = `Commit ${commit.id.slice(0, 7)}`;

  if (!ACCOUNT_NOREPLY.test(commit.author)) {
    problems.push(
      `${name}: the author address is not a GitHub noreply address.`,
    );
  }
  if (
    !ACCOUNT_NOREPLY.test(commit.committer) &&
    commit.committer !== GITHUB_ITSELF
  ) {
    problems.push(
      `${name}: the committer address is not a GitHub noreply address.`,
    );
  }

  let line = 0;
  for (const text of commit.message.split("\n")) {
    const found = CO_AUTHOR_LINE.exec(text);
    if (!found) continue;
    line += 1;
    const address = NAME_AND_ADDRESS.exec(found[1] ?? "")?.[1];
    if (address === undefined) {
      problems.push(`${name}: co-author line ${String(line)} can't be read.`);
    } else if (!ACCOUNT_NOREPLY.test(address) && address !== MODEL) {
      problems.push(
        `${name}: co-author line ${String(line)} does not use a GitHub noreply address.`,
      );
    }
  }

  return problems;
}

/**
 * Lists every address in these commits that breaks the rule.
 *
 * A problem names the commit and the place, never the address. CI logs
 * are public, and the point of the rule is to keep such addresses out.
 */
export function checkCommits(commits: Commit[]): string[] {
  if (commits.length === 0) return ["There are no commits to check."];
  return commits.flatMap(checkCommit);
}
