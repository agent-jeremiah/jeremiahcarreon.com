import { describe, expect, test } from "vitest";
import { gateRange, lastPackaged, tagFor } from "./releases.ts";

// The deploy workflow publishes each commit's package as a release, under
// a tag named for the commit. That only happens after the review gate and
// every check have passed. So a commit with such a tag is one the gate has
// already passed, along with every commit before it.
//
// Before a deploy, the gate asks about every commit on the main line that
// came after the last one with a package. It does not just ask about the
// newest merge. A merge whose own run failed, or was dropped because a
// newer merge was waiting, would otherwise go live with the next merge
// and never be asked about.

// Made-up commit IDs. The main line in these tests is e, d, c, b, a,
// newest first. So a is the first commit of the repo, and e is the commit
// about to be deployed.
const id = (letter: string) => letter.repeat(40);
const a = id("a");
const b = id("b");
const c = id("c");
const d = id("d");
const e = id("e");
const line = [e, d, c, b, a];

/** The tags the deploy workflow would have made for these commits. */
const packaged = (...commits: string[]) =>
  new Map(commits.map((commit) => [`site-${commit}`, commit]));

describe("the tag of the release that holds a commit's package", () => {
  test("is site- and the full commit ID", () => {
    expect(tagFor(a)).toBe(`site-${a}`);
    expect(tagFor("0123456789abcdef0123456789abcdef01234567")).toBe(
      "site-0123456789abcdef0123456789abcdef01234567",
    );
  });

  test.each([
    ["a short ID", "aaaaaaa"],
    ["an ID with a capital letter", `A${"a".repeat(39)}`],
    ["an ID one character too long", "a".repeat(41)],
    ["nothing", ""],
    ["a name", "HEAD"],
    ["an ID with a space after it", `${a} `],
    ["an ID with a line break after it", `${a}\n`],
    ["an ID with a path in front", `../${a}`],
  ])("%s is refused, so no tag is ever made from one", (_label, commit) => {
    expect(() => tagFor(commit)).toThrow("That is not a full commit ID.");
  });
});

describe("the last commit with a package", () => {
  test("is nothing when no commit has one", () => {
    expect(lastPackaged(line, new Map())).toBeNull();
  });

  test("is the commit before, when its run went through", () => {
    expect(lastPackaged(line, packaged(d))).toBe(d);
  });

  test("is the newest one, when several have a package", () => {
    expect(lastPackaged(line, packaged(a, b, c, d))).toBe(d);
    expect(lastPackaged(line, packaged(b, a))).toBe(b);
  });

  test("skips a commit whose run failed or was dropped, back to one that has a package", () => {
    // d and c have no package. b has one.
    expect(lastPackaged(line, packaged(b))).toBe(b);
  });

  test("is never the commit that is being deployed, even on a second run for it", () => {
    expect(lastPackaged(line, packaged(e, d))).toBe(d);
    expect(lastPackaged(line, packaged(e))).toBeNull();
  });

  test("a tag that names one commit and points at another does not count", () => {
    const tags = new Map([
      [`site-${d}`, c],
      [`site-${b}`, b],
    ]);
    expect(lastPackaged(line, tags)).toBe(b);
  });

  test.each([
    ["a version tag", "v1.0.0"],
    ["a tag with no commit in it", "site-latest"],
    ["the right name with a capital letter", `Site-${d}`],
    ["the right name with more after it", `site-${d}-again`],
    ["the right name with more before it", `old-site-${d}`],
    ["the commit ID alone", d],
  ])("%s on the commit before does not count", (_label, name) => {
    expect(lastPackaged(line, new Map([[name, d]]))).toBeNull();
  });

  test("a package for a commit that is not on the main line does not count", () => {
    expect(lastPackaged(line, packaged(id("f")))).toBeNull();
  });

  test("is nothing for a line of one commit, and for no commits at all", () => {
    expect(lastPackaged([a], packaged(a))).toBeNull();
    expect(lastPackaged([], packaged(a))).toBeNull();
  });
});

describe("the commits the gate asks about before a deploy", () => {
  test("with no package yet, every commit after the first one", () => {
    expect(gateRange(line, new Map(), "unpackaged").range).toBe(`${a}..${e}`);
  });

  test("with a package for the commit before, the new commit alone", () => {
    expect(gateRange(line, packaged(a, b, c, d), "unpackaged").range).toBe(
      `${d}..${e}`,
    );
  });

  test("a commit whose run failed or was dropped is asked about again", () => {
    // The runs for d and c never made a package. Both are in the range.
    expect(gateRange(line, packaged(b), "unpackaged").range).toBe(`${b}..${e}`);
  });

  test("a second run for the same commit asks what the first run asked", () => {
    expect(gateRange(line, packaged(d, e), "unpackaged").range).toBe(
      `${d}..${e}`,
    );
  });

  test("a tag that points at another commit can't cut the range short", () => {
    const tags = new Map([[`site-${d}`, c]]);
    expect(gateRange(line, tags, "unpackaged").range).toBe(`${a}..${e}`);
  });
});

describe("the commits the gate asks about when it is run by hand", () => {
  test("every commit after the first one, whatever has a package", () => {
    expect(gateRange(line, packaged(b, c, d), "all").range).toBe(`${a}..${e}`);
    expect(gateRange(line, new Map(), "all").range).toBe(`${a}..${e}`);
  });
});

describe("a line of commits that can't be used", () => {
  test("no commits at all: it throws, and gives no range", () => {
    expect(() => gateRange([], new Map(), "unpackaged")).toThrow(
      "There are no commits.",
    );
    expect(() => gateRange([], new Map(), "all")).toThrow(
      "There are no commits.",
    );
  });

  test.each([
    ["first", ["HEAD", d, a]],
    ["in the middle", [e, "dddd", a]],
    ["last", [e, d, ""]],
  ])(
    "something that is not a full commit ID, %s in the line: it throws",
    (_label, bad) => {
      expect(() => gateRange(bad, new Map(), "unpackaged")).toThrow(
        "That is not a full commit ID.",
      );
      expect(() => gateRange(bad, new Map(), "all")).toThrow(
        "That is not a full commit ID.",
      );
    },
  );
});

// Routine. The sentence goes to the job's log, next to the range.
describe("what it says about where the range starts", () => {
  test("with no package yet", () => {
    expect(gateRange(line, new Map(), "unpackaged").why).toBe(
      "No commit has a package yet. The gate asks about every commit after the first one.",
    );
  });

  test("with one commit after the last package", () => {
    expect(gateRange(line, packaged(d), "unpackaged").why).toBe(
      "The last commit with a package is ddddddd. The gate asks about the 1 commit after it.",
    );
  });

  test("with several commits after the last package", () => {
    expect(gateRange(line, packaged(b), "unpackaged").why).toBe(
      "The last commit with a package is bbbbbbb. The gate asks about the 3 commits after it.",
    );
  });

  test("when it is run by hand", () => {
    expect(gateRange(line, packaged(d), "all").why).toBe(
      "The gate asks about every commit after the first one.",
    );
  });

  test("a repo with one commit gives a range with nothing in it", () => {
    expect(gateRange([a], new Map(), "unpackaged").range).toBe(`${a}..${a}`);
  });
});
