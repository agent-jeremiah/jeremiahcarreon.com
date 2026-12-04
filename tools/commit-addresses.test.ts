import { describe, expect, test } from "vitest";
import { checkCommits, parseLog, type Commit } from "./commit-addresses.ts";

const agent = "364646784+agent-jeremiah@users.noreply.github.com";
const owner = "16327591+jeremiahcarreon@users.noreply.github.com";
const personal = "someone@example.com";

// What the check says about the invented commit below, for each place an
// address can sit. The tests name the exact message, so a check that
// reported the wrong place would fail them.
const authorRefused =
  "Commit 1111111: the author address is not a GitHub noreply address.";
const committerRefused =
  "Commit 1111111: the committer address is not a GitHub noreply address.";
const coAuthorRefused =
  "Commit 1111111: co-author line 1 does not use a GitHub noreply address.";

function commit(parts: Partial<Commit>): Commit {
  return {
    id: "1111111111111111111111111111111111111111",
    author: agent,
    committer: agent,
    message: "Add a thing\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n",
    ...parts,
  };
}

describe("commits that follow the rule", () => {
  test("the agent's noreply address as author and committer", () => {
    expect(checkCommits([commit({})])).toEqual([]);
  });

  test("a merge made with GitHub's button, which GitHub commits", () => {
    const merge = commit({ author: owner, committer: "noreply@github.com" });
    expect(checkCommits([merge])).toEqual([]);
  });

  test("a co-author line with the owner's noreply address", () => {
    const message = `Add the rules\n\nCo-Authored-By: Jeremiah Carreon <${owner}>\nCo-Authored-By: Claude <noreply@anthropic.com>\n`;
    expect(checkCommits([commit({ message })])).toEqual([]);
  });

  test("a noreply address in the older form, with no number", () => {
    const old = "agent-jeremiah@users.noreply.github.com";
    expect(checkCommits([commit({ author: old })])).toEqual([]);
  });

  test("a message with no co-author line", () => {
    expect(
      checkCommits([commit({ message: "Merge pull request #1" })]),
    ).toEqual([]);
  });
});

describe("a personal or work address", () => {
  test("as the author is refused", () => {
    expect(checkCommits([commit({ author: personal })])).toEqual([
      "Commit 1111111: the author address is not a GitHub noreply address.",
    ]);
  });

  test("as the committer is refused", () => {
    expect(checkCommits([commit({ committer: personal })])).toEqual([
      "Commit 1111111: the committer address is not a GitHub noreply address.",
    ]);
  });

  test("in a co-author line is refused", () => {
    const message = `Add a thing\n\nCo-Authored-By: Someone <${personal}>\n`;
    expect(checkCommits([commit({ message })])).toEqual([
      "Commit 1111111: co-author line 1 does not use a GitHub noreply address.",
    ]);
  });

  test.each(["co-authored-by", "CO-AUTHORED-BY", "Co-authored-by"])(
    "in a co-author line written as %s is refused",
    (key) => {
      const message = `Add a thing\n\n${key}: Someone <${personal}>\n`;
      expect(checkCommits([commit({ message })])).toEqual([coAuthorRefused]);
    },
  );

  test("in an indented co-author line is refused", () => {
    const message = `Add a thing\n\n   Co-Authored-By: Someone <${personal}>\n`;
    expect(checkCommits([commit({ message })])).toEqual([coAuthorRefused]);
  });

  test("is never repeated in the report", () => {
    const message = `Add a thing\n\nCo-Authored-By: Someone <${personal}>\n`;
    const problems = checkCommits([
      commit({ author: personal, committer: personal, message }),
    ]);
    expect(problems).toEqual([
      authorRefused,
      committerRefused,
      coAuthorRefused,
    ]);
    expect(problems.join("\n")).not.toContain("example.com");
    expect(problems.join("\n")).not.toContain("Someone");
  });
});

describe("the two exceptions stay narrow", () => {
  test("the model's address is refused as an author", () => {
    expect(checkCommits([commit({ author: "noreply@anthropic.com" })])).toEqual(
      [authorRefused],
    );
  });

  test("the model's address is refused as a committer", () => {
    expect(
      checkCommits([commit({ committer: "noreply@anthropic.com" })]),
    ).toEqual([committerRefused]);
  });

  test("GitHub's own address is refused as an author", () => {
    expect(checkCommits([commit({ author: "noreply@github.com" })])).toEqual([
      authorRefused,
    ]);
  });

  test("GitHub's own address is refused in a co-author line", () => {
    const message =
      "Add a thing\n\nCo-Authored-By: GitHub <noreply@github.com>\n";
    expect(checkCommits([commit({ message })])).toEqual([coAuthorRefused]);
  });
});

describe("addresses made to look right", () => {
  test.each([
    ["a longer domain", "1+x@users.noreply.github.com.example.com"],
    ["a different domain that starts the same", "1+x@users.noreply.github.co"],
    ["a subdomain trick", "1+x@evil.users.noreply.github.com"],
    ["two at signs", "someone@example.com@users.noreply.github.com"],
    ["capital letters in the domain", "1+x@USERS.NOREPLY.GITHUB.COM"],
    ["a space inside", "1+x @users.noreply.github.com"],
    [
      "a line break inside",
      "1+x@users.noreply.github.com\nsomeone@example.com",
    ],
    ["no name before the at sign", "@users.noreply.github.com"],
    ["an empty address", ""],
    ["a model address on a longer domain", "noreply@anthropic.com.example.com"],
  ])("%s is refused as an author", (_label, address) => {
    expect(checkCommits([commit({ author: address })])).toEqual([
      authorRefused,
    ]);
  });

  test.each([
    ["a longer domain", "noreply@anthropic.com.example.com"],
    ["a different name", "claude@anthropic.com"],
    ["capital letters", "NoReply@Anthropic.com"],
  ])("%s is refused in a co-author line", (_label, address) => {
    const message = `Add a thing\n\nCo-Authored-By: Claude <${address}>\n`;
    expect(checkCommits([commit({ message })])).toEqual([coAuthorRefused]);
  });
});

describe("co-author lines that can't be read", () => {
  test.each([
    ["no address", "Co-Authored-By: Someone"],
    [
      "no closing bracket",
      "Co-Authored-By: Someone <1+x@users.noreply.github.com",
    ],
    ["two addresses", `Co-Authored-By: A <${agent}> <${personal}>`],
    ["text after the address", `Co-Authored-By: A <${agent}> and ${personal}`],
  ])("%s is refused", (_label, line) => {
    const message = `Add a thing\n\n${line}\n`;
    expect(checkCommits([commit({ message })])).toEqual([
      "Commit 1111111: co-author line 1 can't be read.",
    ]);
  });
});

describe("several commits", () => {
  test("each problem names its own commit and line", () => {
    const first = commit({ author: personal });
    const second = commit({
      id: "2222222222222222222222222222222222222222",
      message: `Add a thing\n\nCo-Authored-By: A <${owner}>\nCo-Authored-By: B <${personal}>\n`,
    });
    expect(checkCommits([first, commit({}), second])).toEqual([
      "Commit 1111111: the author address is not a GitHub noreply address.",
      "Commit 2222222: co-author line 2 does not use a GitHub noreply address.",
    ]);
  });

  test("an empty list is a problem, because it proves nothing", () => {
    expect(checkCommits([])).toEqual(["There are no commits to check."]);
  });
});

describe("reading git's output", () => {
  // One record per commit: id, author, committer, and message, each ended
  // by a zero byte, and the record ended by the byte 0x01.
  const record = (c: Commit) =>
    `${c.id}\0${c.author}\0${c.committer}\0${c.message}\0\x01\n`;

  test("one commit", () => {
    const one = commit({});
    expect(parseLog(record(one))).toEqual([one]);
  });

  test("several commits, with blank lines and odd characters in a message", () => {
    const one = commit({
      message: "Fix it\n\n\nA line with <brackets> and | bars\n",
    });
    const two = commit({ id: "2222222222222222222222222222222222222222" });
    expect(parseLog(record(one) + record(two))).toEqual([one, two]);
  });

  test("no output gives no commits", () => {
    expect(parseLog("")).toEqual([]);
  });

  test("output in another shape is refused", () => {
    expect(() => parseLog("not what git prints")).toThrow(
      /not in the expected shape/,
    );
  });
});
