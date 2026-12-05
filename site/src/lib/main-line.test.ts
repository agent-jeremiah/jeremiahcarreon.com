import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { readMainLine } from "./main-line";

// A small repo, made for these tests. Its main line is three commits. A
// side branch holds a merge whose words look like a merged pull request,
// and that one is not on the main line.
//
//   First --- Main work --------------------- Merge #1   (main)
//      \                                      /
//       +---- Side work --- Merge #9 --------+           (side)
//        \                  /
//         +-- Other work --+                             (other)

let top: string;
let repo: string;

function git(folder: string, ...args: string[]): string {
  return execFileSync(
    "git",
    [
      "-c",
      "user.name=A test",
      "-c",
      "user.email=test@users.noreply.github.com",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "init.defaultBranch=main",
      "-c",
      "protocol.file.allow=always",
      ...args,
    ],
    { cwd: folder, encoding: "utf8" },
  ).trim();
}

const ODD = `Fix "quotes", a | pipe, a %s sign, and a tab\there`;

beforeAll(() => {
  top = mkdtempSync(join(tmpdir(), "main-line-"));
  repo = join(top, "repo");
  mkdirSync(repo);
  git(repo, "init", "--quiet");
  git(repo, "commit", "--quiet", "--allow-empty", "-m", "First");
  git(repo, "checkout", "--quiet", "-b", "other");
  git(repo, "commit", "--quiet", "--allow-empty", "-m", "Other work");
  git(repo, "checkout", "--quiet", "-b", "side", "main");
  git(repo, "commit", "--quiet", "--allow-empty", "-m", "Side work");
  git(
    repo,
    "merge",
    "--quiet",
    "--no-ff",
    "-m",
    "Merge pull request #9 from agent-jeremiah/hidden",
    "other",
  );
  git(repo, "checkout", "--quiet", "main");
  git(repo, "commit", "--quiet", "--allow-empty", "-m", ODD);
  git(
    repo,
    "merge",
    "--quiet",
    "--no-ff",
    "-m",
    "Merge pull request #1 from agent-jeremiah/real",
    "side",
  );
});

afterAll(() => {
  rmSync(top, { recursive: true, force: true });
});

describe("the main line of a repo", () => {
  test("the test's own repo has six commits, and a merge that is not on the main line", () => {
    expect(git(repo, "rev-list", "--count", "HEAD")).toBe("6");
    expect(git(repo, "log", "--format=%s", "HEAD")).toContain(
      "Merge pull request #9 from agent-jeremiah/hidden",
    );
  });

  test("is each commit from the newest back to the first, by first parents only", () => {
    const { line } = readMainLine(repo);
    expect(line.map((commit) => commit.subject)).toEqual([
      "Merge pull request #1 from agent-jeremiah/real",
      ODD,
      "First",
    ]);
  });

  test("gives each commit's ID and its parents' IDs, as git has them", () => {
    const { line } = readMainLine(repo);
    const ids = git(repo, "rev-list", "--first-parent", "HEAD").split("\n");
    expect(line.map((commit) => commit.id)).toEqual(ids);
    expect(line.map((commit) => commit.parents.length)).toEqual([2, 1, 0]);
    expect(line[0].parents).toEqual([ids[1], git(repo, "rev-parse", "side")]);
    expect(line[1].parents).toEqual([ids[2]]);
    for (const commit of line) expect(commit.id).toMatch(/^[0-9a-f]{40}$/);
  });

  test("keeps a subject whole: quote marks, a pipe, a percent sign, and a tab", () => {
    expect(readMainLine(repo).line[1].subject).toBe(ODD);
  });

  test("says a whole clone is whole", () => {
    expect(readMainLine(repo).shallow).toBe(false);
  });

  test("says a shallow clone is shallow, though its one commit looks like a first commit", () => {
    const shallow = join(top, "shallow");
    git(top, "clone", "--quiet", "--depth", "1", `file://${repo}`, shallow);
    const found = readMainLine(shallow);
    expect(found.shallow).toBe(true);
    // Git hides the parents it did not fetch. So the flag is the only
    // way to tell this commit from a real first commit.
    expect(found.line).toHaveLength(1);
    expect(found.line[0].subject).toBe(
      "Merge pull request #1 from agent-jeremiah/real",
    );
    expect(found.line[0].parents).toEqual([]);
  });

  test("reads the folder it is given, not the one the build runs in", () => {
    const here = readMainLine(import.meta.dirname);
    expect(here.line[0].id).not.toBe(readMainLine(repo).line[0].id);
    expect(here.line.length).toBeGreaterThan(3);
  });
});
