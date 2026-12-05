import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

// releases.test.ts says which commits the gate asks about. These tests run
// the command for real, in repos made fresh in a temporary folder, with
// the real git. No test uses the network.

const command = join(import.meta.dirname, "gate-range.ts");

let folder = "";

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "gate-range-test-"));
});

afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

// The machine's own git settings stay out: no signing, no hooks, and a
// made-up author. The ceiling keeps git from finding a repo above the
// temporary folder.
const env = () => ({
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_CEILING_DIRECTORIES: folder,
  GIT_AUTHOR_NAME: "A test",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "A test",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
});

/**
 * A repo whose main branch looks like this one's: a first commit, and
 * then one merge commit for each pull request.
 */
class Repo {
  readonly dir: string;
  /** The first commit on main. */
  readonly start: string;
  private count = 0;

  constructor() {
    this.dir = mkdtempSync(join(folder, "repo-"));
    this.git("init", "--quiet", "--initial-branch=main");
    writeFileSync(join(this.dir, "README.md"), "A readme.\n");
    this.git("add", "--all");
    this.git("commit", "--quiet", "-m", "Start");
    this.start = this.git("rev-parse", "HEAD");
  }

  git(...args: string[]): string {
    return execFileSync("git", args, {
      cwd: this.dir,
      env: env(),
      encoding: "utf8",
    }).trim();
  }

  /** Merges one pull request into main. Gives the merge and the commit it brought in. */
  merge(): { merge: string; brought: string } {
    this.count += 1;
    const name = `change-${String(this.count)}`;
    this.git("switch", "--quiet", "--create", name);
    writeFileSync(join(this.dir, `${name}.txt`), `${name}\n`);
    this.git("add", "--all");
    this.git("commit", "--quiet", "-m", `Change ${String(this.count)}`);
    const brought = this.git("rev-parse", "HEAD");
    this.git("switch", "--quiet", "main");
    this.git("merge", "--quiet", "--no-ff", "-m", `Merge ${name}`, name);
    return { merge: this.git("rev-parse", "HEAD"), brought };
  }

  /** Marks a commit as packaged, the way the deploy workflow does. */
  packaged(commit: string): void {
    this.git("tag", `site-${commit}`, commit);
  }
}

/** A repo with three merged pull requests. */
function threeMerges() {
  const repo = new Repo();
  const first = repo.merge();
  const second = repo.merge();
  const third = repo.merge();
  return { repo, first, second, third };
}

function run(dir: string, ...args: string[]) {
  const result = spawnSync(process.execPath, [command, ...args], {
    cwd: dir,
    env: env(),
    encoding: "utf8",
  });
  return {
    exitCode: result.status,
    out: result.stdout,
    said: result.stderr.trim(),
  };
}

// A control. It passes before any code is written, and shows that the
// helper above makes the history these tests need.
describe("the test's own repos", () => {
  test("have a main line of the first commit and one merge for each pull request", () => {
    const { repo, first, second, third } = threeMerges();
    expect(repo.git("rev-list", "--first-parent", "HEAD").split("\n")).toEqual([
      third.merge,
      second.merge,
      first.merge,
      repo.start,
    ]);
    // A merge has two parents, and the commit it brought in is not on
    // the main line.
    expect(
      repo.git("rev-list", "--parents", "-n", "1", third.merge).split(" "),
    ).toEqual([third.merge, second.merge, third.brought]);
  });
});

describe("the range before a deploy", () => {
  test("with no package yet, it starts at the first commit", () => {
    const { repo, third } = threeMerges();
    expect(run(repo.dir)).toMatchObject({
      exitCode: 0,
      out: `${repo.start}..${third.merge}\n`,
    });
  });

  test("with a package for the commit before, it holds the new commit alone", () => {
    const { repo, first, second, third } = threeMerges();
    repo.packaged(first.merge);
    repo.packaged(second.merge);
    expect(run(repo.dir)).toMatchObject({
      exitCode: 0,
      out: `${second.merge}..${third.merge}\n`,
    });
  });

  test("a commit whose run failed or was dropped is asked about again", () => {
    const { repo, first, second, third } = threeMerges();
    repo.packaged(first.merge);
    const { exitCode, out } = run(repo.dir);
    expect(exitCode).toBe(0);
    expect(out).toBe(`${first.merge}..${third.merge}\n`);
    // The gate walks the main line of that range. Both merges are on it.
    expect(
      repo
        .git("rev-list", "--first-parent", "--reverse", out.trim())
        .split("\n"),
    ).toEqual([second.merge, third.merge]);
  });

  test("on a second run for the same commit, it starts where the first run did", () => {
    const { repo, second, third } = threeMerges();
    repo.packaged(second.merge);
    repo.packaged(third.merge);
    expect(run(repo.dir).out).toBe(`${second.merge}..${third.merge}\n`);
  });

  test("a tag made with a message counts, like a plain one", () => {
    const { repo, second, third } = threeMerges();
    repo.git(
      "tag",
      "--annotate",
      "-m",
      "A package",
      `site-${second.merge}`,
      second.merge,
    );
    expect(run(repo.dir).out).toBe(`${second.merge}..${third.merge}\n`);
  });

  test("a tag that names one commit and points at another does not count", () => {
    const { repo, first, second, third } = threeMerges();
    repo.git("tag", `site-${second.merge}`, first.merge);
    expect(run(repo.dir).out).toBe(`${repo.start}..${third.merge}\n`);
  });

  test("a tag that names a commit and points at its files, not at the commit, does not count", () => {
    const { repo, second, third } = threeMerges();
    const tree = repo.git("rev-parse", `${second.merge}^{tree}`);
    repo.git("tag", `site-${second.merge}`, tree);
    expect(run(repo.dir).out).toBe(`${repo.start}..${third.merge}\n`);
  });

  test("a package for a commit that came in on a branch does not count: only the main line does", () => {
    const { repo, second, third } = threeMerges();
    repo.packaged(second.brought);
    expect(run(repo.dir).out).toBe(`${repo.start}..${third.merge}\n`);
  });

  test("a tag under another name does not count", () => {
    const { repo, second, third } = threeMerges();
    repo.git("tag", "v1.0.0", second.merge);
    repo.git("tag", "site-latest", second.merge);
    repo.git("tag", `packages/site-${second.merge}`, second.merge);
    expect(run(repo.dir).out).toBe(`${repo.start}..${third.merge}\n`);
  });

  test("it works the way CI checks a commit out, with no branch", () => {
    const { repo, second, third } = threeMerges();
    repo.packaged(second.merge);
    repo.git("switch", "--quiet", "--detach", third.merge);
    repo.git("branch", "--quiet", "-D", "main");
    expect(run(repo.dir).out).toBe(`${second.merge}..${third.merge}\n`);
  });

  test("it reads the commit that is checked out, and not a newer one on main", () => {
    const { repo, first, second } = threeMerges();
    repo.packaged(first.merge);
    repo.git("switch", "--quiet", "--detach", second.merge);
    expect(run(repo.dir).out).toBe(`${first.merge}..${second.merge}\n`);
  });
});

describe("the range when the gate is run by hand", () => {
  test("with --all, it starts at the first commit whatever has a package", () => {
    const { repo, first, second, third } = threeMerges();
    repo.packaged(first.merge);
    repo.packaged(second.merge);
    expect(run(repo.dir, "--all")).toMatchObject({
      exitCode: 0,
      out: `${repo.start}..${third.merge}\n`,
    });
  });
});

describe("what the command prints", () => {
  test("the range alone on standard output, in the form the gate's command takes", () => {
    const { repo, second } = threeMerges();
    repo.packaged(second.merge);
    const { out } = run(repo.dir);
    expect(out).toMatch(/^[0-9a-f]{40}\.\.[0-9a-f]{40}\n$/);
  });

  test("the reason apart from it, so the job's log shows it and the range stays clean", () => {
    const { repo, second } = threeMerges();
    repo.packaged(second.merge);
    expect(run(repo.dir).said).toBe(
      `The last commit with a package is ${second.merge.slice(0, 7)}. The gate asks about the 1 commit after it.`,
    );
    expect(run(repo.dir, "--all").said).toBe(
      "The gate asks about every commit after the first one.",
    );
  });
});

describe("when the command can't give a range", () => {
  test.each([
    ["an argument it doesn't know", ["--everything"]],
    ["a commit as an argument", ["HEAD"]],
    ["two arguments", ["--all", "--all"]],
    ["an empty argument", [""]],
  ])("%s: it ends with 2 and prints no range", (_label, args) => {
    const { repo } = threeMerges();
    expect(run(repo.dir, ...args)).toEqual({
      exitCode: 2,
      out: "",
      said: "Give no argument, or --all.",
    });
  });

  test("outside a repo: it ends with 1 and prints no range", () => {
    const empty = mkdtempSync(join(folder, "no-repo-"));
    const result = run(empty);
    expect(result.exitCode).toBe(1);
    expect(result.out).toBe("");
    expect(result.said).toBe("git could not list the commits here.");
  });

  test("in a repo with no commits: it ends with 1 and prints no range", () => {
    const bare = mkdtempSync(join(folder, "no-commits-"));
    execFileSync("git", ["init", "--quiet", "--initial-branch=main"], {
      cwd: bare,
      env: env(),
    });
    const result = run(bare);
    expect(result.exitCode).toBe(1);
    expect(result.out).toBe("");
    expect(result.said).toBe("git could not list the commits here.");
  });
});
