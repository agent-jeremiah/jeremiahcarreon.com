import { describe, expect, test } from "vitest";
import { describeBuild } from "./build-info";

const commit = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const repo = "https://github.com/jeremiahcarreon/jeremiahcarreon.com";
const now = new Date("2026-12-04T05:14:09.512Z");

const inActions = {
  GITHUB_ACTIONS: "true",
  GITHUB_REPOSITORY: "jeremiahcarreon/jeremiahcarreon.com",
  GITHUB_RUN_ID: "47267896540",
};

function build(parts: {
  commit?: string;
  dirty?: boolean;
  env?: Record<string, string | undefined>;
}) {
  return describeBuild({
    commit: parts.commit ?? commit,
    dirty: parts.dirty ?? false,
    env: parts.env ?? {},
    now,
    repo,
  });
}

describe("the commit", () => {
  test("is kept whole, and shortened to 7 characters for the barcode", () => {
    const info = build({});
    expect(info.commit).toBe(commit);
    expect(info.short).toBe("4b825dc");
  });

  test("is printed in groups of four, like the digits under a label's barcode", () => {
    expect(build({}).shortGroups).toEqual(["4b82", "5dc"]);
  });

  test("links to that commit in the repo", () => {
    expect(build({}).commitUrl).toBe(`${repo}/commit/${commit}`);
  });

  test.each([
    ["a short ID", "4b825dc"],
    ["capital letters", commit.toUpperCase()],
    ["a letter outside hex", `g${commit.slice(1)}`],
    ["41 characters", `${commit}0`],
    ["a branch name", "main"],
    ["an empty value", ""],
    ["an ID with a line break", `${commit}\n`],
    ["an ID with a path in it", `../${commit.slice(3)}`],
  ])("%s stops the build", (_label, value) => {
    expect(() => build({ commit: value })).toThrow(
      /commit ID is not 40 hex characters/,
    );
  });
});

describe("the ship date", () => {
  test("is the build time, in UTC, to the second", () => {
    const info = build({});
    expect(info.builtAt).toBe("2026-12-04T05:14:09Z");
    expect(info.shipDate).toBe("04 DEC 2026");
    expect(info.shipTime).toBe("05:14 UTC");
  });

  test("uses the UTC day, not the local one", () => {
    const info = describeBuild({
      commit,
      dirty: false,
      env: {},
      now: new Date("2026-01-01T00:00:30Z"),
      repo,
    });
    expect(info.shipDate).toBe("01 JAN 2026");
    expect(info.shipTime).toBe("00:00 UTC");
  });
});

describe("the CI run", () => {
  test("is linked when this repo's CI made the build", () => {
    expect(build({ env: inActions }).run).toEqual({
      id: "47267896540",
      url: `${repo}/actions/runs/47267896540`,
    });
  });

  test("is left out of a build made outside CI", () => {
    expect(build({ env: {} }).run).toBeUndefined();
  });

  test("is left out when only some of the values are there", () => {
    expect(
      build({ env: { GITHUB_RUN_ID: "47267896540" } }).run,
    ).toBeUndefined();
  });

  test("is left out of a build made by a fork's CI", () => {
    const env = {
      ...inActions,
      GITHUB_REPOSITORY: "someone/jeremiahcarreon.com",
    };
    expect(build({ env }).run).toBeUndefined();
  });

  test.each([
    ["letters", "47x"],
    ["a command", "1; rm -rf ."],
    ["a path", "../../settings"],
    ["an empty value", ""],
    ["a line break", "47\n48"],
  ])("a run number with %s stops the build", (_label, id) => {
    const env = { ...inActions, GITHUB_RUN_ID: id };
    expect(() => build({ env })).toThrow(/run number that is not a number/);
  });

  test("a missing run number in CI stops the build", () => {
    const env = { ...inActions, GITHUB_RUN_ID: undefined };
    expect(() => build({ env })).toThrow(/run number that is not a number/);
  });
});

describe("changes that are not in the commit", () => {
  test("are reported, so the receipt can say so", () => {
    expect(build({ dirty: true }).dirty).toBe(true);
    expect(build({ dirty: false }).dirty).toBe(false);
  });
});
