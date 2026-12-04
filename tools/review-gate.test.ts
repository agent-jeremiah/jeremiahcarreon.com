import { describe, expect, test } from "vitest";
import { judgeMerge, type MergeFacts, type Review } from "./review-gate.ts";

const rules = {
  owner: "jeremiahcarreon",
  agent: "agent-jeremiah",
  repo: "jeremiahcarreon.com",
  branch: "main",
};

const merge = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const before = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const head = "cccccccccccccccccccccccccccccccccccccccc";
const older = "dddddddddddddddddddddddddddddddddddddddd";
const tree = "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";

function review(parts: Partial<Review>): Review {
  return {
    user: "jeremiahcarreon",
    state: "APPROVED",
    commit: head,
    at: "2026-12-04T05:00:00Z",
    ...parts,
  };
}

type Pull = NonNullable<MergeFacts["pull"]>;

function facts(
  parts: Partial<MergeFacts>,
  pull: Partial<Pull> = {},
): MergeFacts {
  return {
    commit: merge,
    parents: [before, head],
    verified: true,
    tree,
    treeOfParentsMerged: tree,
    pull: {
      number: 7,
      merged: true,
      mergeCommit: merge,
      base: "jeremiahcarreon/jeremiahcarreon.com:main",
      head: "agent-jeremiah/jeremiahcarreon.com",
      headCommit: head,
      author: "agent-jeremiah",
      commits: [
        { id: older, verified: true },
        { id: head, verified: true },
      ],
      reviews: [review({})],
      ...pull,
    },
    ...parts,
  };
}

const judge = (given: MergeFacts) => judgeMerge(given, rules);

describe("a merge that follows the rules", () => {
  test("an agent pull request, approved by the owner on its last commit", () => {
    expect(judge(facts({}))).toEqual([]);
  });

  test("an approval that came after a request for changes", () => {
    const reviews = [
      review({ state: "CHANGES_REQUESTED", at: "2026-12-04T04:00:00Z" }),
      review({ at: "2026-12-04T05:00:00Z" }),
    ];
    expect(judge(facts({}, { reviews }))).toEqual([]);
  });

  test("a comment after the approval does not undo it", () => {
    const reviews = [
      review({ at: "2026-12-04T05:00:00Z" }),
      review({ state: "COMMENTED", at: "2026-12-04T06:00:00Z" }),
    ];
    expect(judge(facts({}, { reviews }))).toEqual([]);
  });

  test("other people's reviews don't matter either way", () => {
    const reviews = [
      review({}),
      review({
        user: "someone",
        state: "CHANGES_REQUESTED",
        at: "2026-12-04T06:00:00Z",
      }),
    ];
    expect(judge(facts({}, { reviews }))).toEqual([]);
  });

  test("reviews are judged by time, not by the order they arrive in", () => {
    const reviews = [
      review({ at: "2026-12-04T05:00:00Z" }),
      review({ state: "DISMISSED", at: "2026-12-04T04:00:00Z" }),
    ];
    expect(judge(facts({}, { reviews }))).toEqual([]);
  });
});

describe("question 1: is it the merge of a pull request from the agent's fork?", () => {
  test("a commit pushed straight to the branch is refused", () => {
    expect(judge(facts({ parents: [before], pull: null }))).toEqual([
      "Commit aaaaaaa: it is not a merge commit.",
    ]);
  });

  test("a merge of three commits is refused", () => {
    expect(judge(facts({ parents: [before, head, older] }))).toContain(
      "Commit aaaaaaa: it is not a merge of exactly two commits.",
    );
  });

  test("a merge with no pull request behind it is refused", () => {
    expect(judge(facts({ pull: null }))).toEqual([
      "Commit aaaaaaa: no merged pull request has it as its merge commit.",
    ]);
  });

  test.each([
    ["a branch in the owner's own repo", "jeremiahcarreon/jeremiahcarreon.com"],
    ["someone else's fork", "someone/jeremiahcarreon.com"],
    [
      "a repo with a name that only starts the same",
      "agent-jeremiah/jeremiahcarreon.com.evil",
    ],
    ["a deleted fork", ""],
  ])("a pull request from %s is refused", (_label, from) => {
    expect(judge(facts({}, { head: from }))).toEqual([
      "Commit aaaaaaa: pull request 7 does not come from the agent's fork.",
    ]);
  });

  test("a pull request opened by another account is refused", () => {
    expect(judge(facts({}, { author: "jeremiahcarreon" }))).toEqual([
      "Commit aaaaaaa: pull request 7 was not opened by the agent.",
    ]);
  });

  test("a pull request into another branch is refused", () => {
    const base = "jeremiahcarreon/jeremiahcarreon.com:other";
    expect(judge(facts({}, { base }))).toEqual([
      "Commit aaaaaaa: pull request 7 was not made against main in this repo.",
    ]);
  });

  test("a pull request that is not merged is refused", () => {
    expect(judge(facts({}, { merged: false }))).toContain(
      "Commit aaaaaaa: pull request 7 is not merged.",
    );
  });

  test("a pull request whose merge commit is a different commit is refused", () => {
    expect(judge(facts({}, { mergeCommit: older }))).toContain(
      "Commit aaaaaaa: it is not the merge commit of pull request 7.",
    );
  });

  test("a merge whose second parent is not the pull request's last commit is refused", () => {
    expect(judge(facts({ parents: [before, older] }))).toContain(
      "Commit aaaaaaa: it does not merge the last commit of pull request 7.",
    );
  });
});

describe("question 2: did the owner approve the pull request's last commit?", () => {
  const refusal =
    "Commit aaaaaaa: the owner's approval is not on the last commit of pull request 7.";

  test("no review at all is refused", () => {
    expect(judge(facts({}, { reviews: [] }))).toEqual([refusal]);
  });

  test("an approval of an older commit is refused", () => {
    const reviews = [review({ commit: older })];
    expect(judge(facts({}, { reviews }))).toEqual([refusal]);
  });

  test("an approval from the agent is refused", () => {
    const reviews = [review({ user: "agent-jeremiah" })];
    expect(judge(facts({}, { reviews }))).toEqual([refusal]);
  });

  test("an approval from a stranger is refused", () => {
    const reviews = [review({ user: "someone" })];
    expect(judge(facts({}, { reviews }))).toEqual([refusal]);
  });

  test("an account name that only looks like the owner's is refused", () => {
    const reviews = [review({ user: "JeremiahCarreon2" })];
    expect(judge(facts({}, { reviews }))).toEqual([refusal]);
  });

  test("an approval that was dismissed later is refused", () => {
    const reviews = [review({ state: "DISMISSED" })];
    expect(judge(facts({}, { reviews }))).toEqual([refusal]);
  });

  test("an approval followed by a request for changes is refused", () => {
    const reviews = [
      review({ at: "2026-12-04T05:00:00Z" }),
      review({ state: "CHANGES_REQUESTED", at: "2026-12-04T06:00:00Z" }),
    ];
    expect(judge(facts({}, { reviews }))).toEqual([refusal]);
  });

  test("a comment alone is refused", () => {
    const reviews = [review({ state: "COMMENTED" })];
    expect(judge(facts({}, { reviews }))).toEqual([refusal]);
  });
});

describe("question 3: is every commit signed and verified?", () => {
  test("an unverified commit in the pull request is refused", () => {
    const commits = [
      { id: older, verified: false },
      { id: head, verified: true },
    ];
    expect(judge(facts({}, { commits }))).toEqual([
      "Commit aaaaaaa: commit ddddddd in pull request 7 is not signed and verified.",
    ]);
  });

  test("an unverified merge commit is refused", () => {
    expect(judge(facts({ verified: false }))).toEqual([
      "Commit aaaaaaa: it is not signed and verified.",
    ]);
  });

  test("a pull request with no commits listed is refused", () => {
    expect(judge(facts({}, { commits: [] }))).toContain(
      "Commit aaaaaaa: pull request 7 lists no commits.",
    );
  });

  test("a commit list that does not end at the pull request's last commit is refused", () => {
    const commits = [{ id: older, verified: true }];
    expect(judge(facts({}, { commits }))).toContain(
      "Commit aaaaaaa: the commits listed for pull request 7 do not end at its last commit.",
    );
  });
});

describe("question 4: does the merge add nothing of its own?", () => {
  test("a merge whose files differ from the plain merge of its parents is refused", () => {
    expect(judge(facts({ treeOfParentsMerged: older }))).toEqual([
      "Commit aaaaaaa: its files are not exactly the merge of its two parents.",
    ]);
  });

  test("a merge whose parents can't be merged without a hand is refused", () => {
    expect(judge(facts({ treeOfParentsMerged: null }))).toEqual([
      "Commit aaaaaaa: its files are not exactly the merge of its two parents.",
    ]);
  });
});

describe("several problems at once", () => {
  test("each one is reported", () => {
    const problems = judge(
      facts(
        { verified: false, treeOfParentsMerged: null },
        { author: "someone", reviews: [] },
      ),
    );
    expect(problems).toEqual([
      "Commit aaaaaaa: pull request 7 was not opened by the agent.",
      "Commit aaaaaaa: the owner's approval is not on the last commit of pull request 7.",
      "Commit aaaaaaa: it is not signed and verified.",
      "Commit aaaaaaa: its files are not exactly the merge of its two parents.",
    ]);
  });
});
