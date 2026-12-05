import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { describeHistory, type LineCommit } from "./history-info";

const repo = "https://github.com/jeremiahcarreon/jeremiahcarreon.com";
const agent = "agent-jeremiah";

/** A made-up commit ID: 40 hex characters that end in the given number. */
const id = (n: number) => n.toString(16).padStart(40, "0");

const first: LineCommit = {
  id: id(1),
  parents: [],
  subject: "First commit: Add the README and the license",
};

/** The merge of a pull request, as GitHub's merge button writes it. */
const merge = (
  at: number,
  number: number,
  from = `${agent}/work-${String(number)}`,
): LineCommit => ({
  id: id(at),
  parents: [id(at - 1), id(1000 + at)],
  subject: `Merge pull request #${String(number)} from ${from}`,
});

/** Git gives the line newest first. The tests write it oldest first. */
function history(oldestFirst: LineCommit[], shallow = false) {
  return describeHistory({
    line: [...oldestFirst].reverse(),
    shallow,
    agent,
    repo,
  });
}

describe("the pull requests that merged", () => {
  test("are the merges on the main line that name a pull request from the agent's account, oldest first", () => {
    const found = history([first, merge(2, 1), merge(3, 2), merge(4, 3)]);
    expect(found?.merged.map((request) => request.number)).toEqual([1, 2, 3]);
    expect(found?.merged.map((request) => request.commit)).toEqual([
      id(2),
      id(3),
      id(4),
    ]);
  });

  test("keep GitHub's numbers, which need not be in order or without gaps", () => {
    const found = history([first, merge(2, 1), merge(3, 31), merge(4, 27)]);
    expect(found?.merged.map((request) => request.number)).toEqual([1, 31, 27]);
  });

  test("each carry their branch and their address on GitHub", () => {
    const found = history([
      first,
      merge(2, 34, `${agent}/phase1-guard-notice`),
      merge(3, 35, `${agent}/feature/with/slashes`),
    ]);
    expect(found?.merged).toEqual([
      {
        number: 34,
        branch: "phase1-guard-notice",
        commit: id(2),
        url: `${repo}/pull/34`,
      },
      {
        number: 35,
        branch: "feature/with/slashes",
        commit: id(3),
        url: `${repo}/pull/35`,
      },
    ]);
  });

  test("come with the address of GitHub's own list of them", () => {
    expect(history([first, merge(2, 1)])?.listUrl).toBe(
      `${repo}/pulls?q=is%3Apr+is%3Amerged+author%3Aagent-jeremiah`,
    );
  });

  test("are none at all when the main line is only the first commit", () => {
    expect(history([first])?.merged).toEqual([]);
  });
});

describe("what is not counted", () => {
  test("a commit with those words that is not a merge", () => {
    const fake: LineCommit = {
      id: id(3),
      parents: [id(2)],
      subject: `Merge pull request #9 from ${agent}/looks-real`,
    };
    const found = history([first, merge(2, 1), fake]);
    expect(found?.merged.map((request) => request.number)).toEqual([1]);
  });

  test("a merge with three parents", () => {
    const octopus: LineCommit = {
      id: id(3),
      parents: [id(2), id(50), id(51)],
      subject: `Merge pull request #9 from ${agent}/looks-real`,
    };
    const found = history([first, merge(2, 1), octopus]);
    expect(found?.merged.map((request) => request.number)).toEqual([1]);
  });

  test("a merge with other words: one branch into another, or GitHub's trial merge of a pull request", () => {
    const found = history([
      first,
      merge(2, 1),
      {
        id: id(3),
        parents: [id(2), id(60)],
        subject: "Merge branch 'phase1-live-files' into phase1-deploy",
      },
      {
        id: id(4),
        parents: [id(3), id(61)],
        subject: `Merge ${id(61)} into ${id(3)}`,
      },
    ]);
    expect(found?.merged.map((request) => request.number)).toEqual([1]);
  });

  test("a pull request from any other account, however close its name", () => {
    const found = history([
      first,
      merge(2, 1),
      merge(3, 2, "someone-else/work"),
      merge(4, 3, `${agent}-2/work`),
      merge(5, 4, `x${agent}/work`),
      merge(6, 5, "Agent-Jeremiah/work"),
    ]);
    expect(found?.merged.map((request) => request.number)).toEqual([1]);
  });

  test("a subject with more words after the branch, or before the first word", () => {
    const found = history([
      first,
      merge(2, 1),
      {
        id: id(3),
        parents: [id(2), id(60)],
        subject: `Merge pull request #2 from ${agent}/work and more`,
      },
      {
        id: id(4),
        parents: [id(3), id(61)],
        subject: ` Merge pull request #3 from ${agent}/work`,
      },
      {
        id: id(5),
        parents: [id(4), id(62)],
        subject: `Revert "Merge pull request #4 from ${agent}/work"`,
      },
    ]);
    expect(found?.merged.map((request) => request.number)).toEqual([1]);
  });

  test("a number that GitHub would not write: zero, a leading zero, or no number", () => {
    const odd = (at: number, number: string): LineCommit => ({
      id: id(at),
      parents: [id(at - 1), id(1000 + at)],
      subject: `Merge pull request #${number} from ${agent}/work`,
    });
    const found = history([
      first,
      merge(2, 1),
      odd(3, "0"),
      odd(4, "07"),
      odd(5, ""),
      odd(6, "1e3"),
      odd(7, "-4"),
    ]);
    expect(found?.merged.map((request) => request.number)).toEqual([1]);
  });
});

describe("the first commit", () => {
  test("is the commit with no parent, where the main line ends", () => {
    const found = history([first, merge(2, 1), merge(3, 2)]);
    expect(found?.first).toEqual({
      commit: id(1),
      url: `${repo}/commit/${id(1)}`,
    });
  });
});

describe("a history that is not all there", () => {
  test("a shallow clone gives no answer, so the page shows no count", () => {
    expect(history([first, merge(2, 1)], true)).toBeUndefined();
  });

  test("a line that ends at a commit that still has a parent gives no answer", () => {
    expect(history([merge(2, 1), merge(3, 2)])).toBeUndefined();
  });
});

describe("a history that can't be trusted stops the build", () => {
  test("no commits at all", () => {
    expect(() => history([])).toThrow("The main line holds no commits.");
  });

  test("the same pull request merged twice", () => {
    expect(() => history([first, merge(2, 7), merge(3, 7)])).toThrow(
      "Pull request 7 is merged twice on the main line.",
    );
  });

  test("a commit ID that is not 40 hex characters", () => {
    const short = { ...merge(2, 1), id: "abc123" };
    expect(() => history([first, short])).toThrow(
      "A commit ID on the main line is not 40 hex characters.",
    );
  });

  test("a commit with no parent that is not at the end of the line", () => {
    const second: LineCommit = { id: id(2), parents: [], subject: "Another" };
    expect(() => history([first, second, merge(3, 1)])).toThrow(
      "The main line holds more than one commit with no parent.",
    );
  });
});

// The count is read from the whole main line. CI checks the code out
// with its whole history. If that ever changes, the build would see a
// shallow clone and the live page would lose its count without a word.
describe("CI's checkout", () => {
  test("fetches the whole history", () => {
    const workflow = readFileSync(
      join(import.meta.dirname, "../../../.github/workflows/ci.yml"),
      "utf8",
    );
    const checkout = /- name: Check out the code\n(?: {6,}.*\n|\n)+/.exec(
      workflow,
    );
    expect(checkout).not.toBeNull();
    expect(checkout?.[0]).toMatch(/^ {10}fetch-depth: 0$/m);
    // One checkout in the file, so there is no other to forget.
    expect(workflow.match(/uses: actions\/checkout@/g)).toHaveLength(1);
  });
});
