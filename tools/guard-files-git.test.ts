import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { parse } from "yaml";
import { changesIn, guardNotice } from "./guard-files.ts";

// guard-files.test.ts says which files are guard files and what the
// notice says. These tests say how the changed files are found, how the
// command behaves when it is run for real, and how CI runs it.
//
// Every repo here is made fresh in a temporary folder, with the real git.
// No test uses the network.

let folder = "";

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "guard-files-test-"));
});

afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

// The machine's own git settings stay out: no signing, no hooks, and a
// made-up author.
const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_AUTHOR_NAME: "A test",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "A test",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
};

/** A repo for one test. It starts with one commit on main that holds a few files of each kind. */
class Repo {
  readonly dir: string;
  /** The first commit on main. */
  readonly start: string;

  constructor() {
    this.dir = mkdtempSync(join(folder, "repo-"));
    this.git("init", "--quiet", "--initial-branch=main");
    this.start = this.commit("Start", {
      "README.md": "A readme.\n",
      "CLAUDE.md": "The rules.\n",
      ".github/workflows/ci.yml": "name: CI\n",
      ".github/rulesets/main.json": "{}\n",
      "infra/agent-vm/build.sh": "echo build\n",
      "site/src/pages/index.astro": "<h1>Home</h1>\n",
      "docs/BRIEF.md": "The brief.\n",
    });
  }

  git(...args: string[]): string {
    return execFileSync("git", args, {
      cwd: this.dir,
      env,
      encoding: "utf8",
    }).trim();
  }

  /** Writes files (or deletes them, for null), commits, and gives the commit's ID. */
  commit(message: string, files: Record<string, string | null> = {}): string {
    for (const [path, text] of Object.entries(files)) {
      if (text === null) {
        rmSync(join(this.dir, path));
      } else {
        mkdirSync(dirname(join(this.dir, path)), { recursive: true });
        writeFileSync(join(this.dir, path), text);
      }
    }
    this.git("add", "--all");
    this.git("commit", "--quiet", "--allow-empty", "-m", message);
    return this.head();
  }

  head(): string {
    return this.git("rev-parse", "HEAD");
  }

  /** Starts a branch at the current commit and moves to it. */
  branch(name: string): void {
    this.git("switch", "--quiet", "--create", name);
  }

  switch(name: string): void {
    this.git("switch", "--quiet", name);
  }
}

/** The changes from main's tip to the branch's tip, the way CI asks for them on a pull request. */
const changes = (repo: Repo, from: string, to: string) =>
  changesIn(repo.dir, `${from}..${to}`);

// A control. It passes before any code is written, and shows that the
// helper above makes real repos.
describe("the test's own repos", () => {
  test("are real: git lists the commits and the files the test made", () => {
    const repo = new Repo();
    repo.branch("change");
    const head = repo.commit("Edit the brief", { "docs/BRIEF.md": "New.\n" });
    expect(repo.git("rev-list", "--count", `${repo.start}..${head}`)).toBe("1");
    expect(repo.git("diff", "--name-only", repo.start, head)).toBe(
      "docs/BRIEF.md",
    );
    expect(repo.git("log", "-1", "--format=%ae")).toBe("test@example.invalid");
  });
});

describe("what a change touches", () => {
  test("ordinary files: every file is found, changed or new", () => {
    const repo = new Repo();
    repo.branch("change");
    const head = repo.commit("Ordinary work", {
      "docs/BRIEF.md": "New.\n",
      "site/src/new.ts": "export {};\n",
    });
    const both = ["docs/BRIEF.md", "site/src/new.ts"];
    expect(changes(repo, repo.start, head)).toEqual({
      atTheEnd: both,
      alongTheWay: both,
    });
  });

  test("nothing: a range from a commit to itself", () => {
    const repo = new Repo();
    expect(changes(repo, repo.start, repo.start)).toEqual({
      atTheEnd: [],
      alongTheWay: [],
    });
  });

  test("an edit to a guard file", () => {
    const repo = new Repo();
    repo.branch("change");
    const head = repo.commit("Edit CI", {
      ".github/workflows/ci.yml": "name: Other\n",
    });
    expect(changes(repo, repo.start, head).atTheEnd).toEqual([
      ".github/workflows/ci.yml",
    ]);
  });

  test("a new guard file", () => {
    const repo = new Repo();
    repo.branch("change");
    const head = repo.commit("Add a workflow", {
      ".github/workflows/another.yml": "name: Another\n",
    });
    expect(changes(repo, repo.start, head).atTheEnd).toEqual([
      ".github/workflows/another.yml",
    ]);
  });

  test("a guard file that is deleted", () => {
    const repo = new Repo();
    repo.branch("change");
    const head = repo.commit("Drop the rules", { "CLAUDE.md": null });
    expect(changes(repo, repo.start, head)).toEqual({
      atTheEnd: ["CLAUDE.md"],
      alongTheWay: ["CLAUDE.md"],
    });
  });

  test("a guard file moved out of its folder: the old place is found, not only the new one", () => {
    const repo = new Repo();
    repo.branch("change");
    repo.git("mv", "infra/agent-vm/build.sh", "docs/build.sh");
    const head = repo.commit("Move the script");
    const both = ["docs/build.sh", "infra/agent-vm/build.sh"];
    expect(changes(repo, repo.start, head)).toEqual({
      atTheEnd: both,
      alongTheWay: both,
    });
  });

  test("an ordinary file moved into a guard folder: the new place is found", () => {
    const repo = new Repo();
    repo.branch("change");
    repo.git("mv", "docs/BRIEF.md", "infra/agent-vm/BRIEF.md");
    const head = repo.commit("Move the brief");
    expect(changes(repo, repo.start, head).atTheEnd).toEqual([
      "docs/BRIEF.md",
      "infra/agent-vm/BRIEF.md",
    ]);
  });

  test("a script that is only made runnable, with no word changed", () => {
    const repo = new Repo();
    repo.branch("change");
    chmodSync(join(repo.dir, "infra/agent-vm/build.sh"), 0o755);
    const head = repo.commit("Make it runnable");
    expect(changes(repo, repo.start, head).atTheEnd).toEqual([
      "infra/agent-vm/build.sh",
    ]);
  });

  test("a guard file swapped for a link to another file", () => {
    const repo = new Repo();
    repo.branch("change");
    rmSync(join(repo.dir, "CLAUDE.md"));
    symlinkSync("docs/BRIEF.md", join(repo.dir, "CLAUDE.md"));
    const head = repo.commit("Link the rules elsewhere");
    expect(changes(repo, repo.start, head).atTheEnd).toEqual(["CLAUDE.md"]);
  });

  test("a file name with a line break in it comes back as one name, not two", () => {
    const repo = new Repo();
    repo.branch("change");
    const odd = "docs/first line\ninfra/agent-vm/build.sh";
    const head = repo.commit("Add an odd name", { [odd]: "Odd.\n" });
    expect(changes(repo, repo.start, head)).toEqual({
      atTheEnd: [odd],
      alongTheWay: [odd],
    });
  });

  test("a file name with letters from another alphabet comes back as it is", () => {
    const repo = new Repo();
    repo.branch("change");
    const odd = ".github/workflows/c\u0456.yml";
    const head = repo.commit("Add a lookalike", { [odd]: "name: Odd\n" });
    expect(changes(repo, repo.start, head).atTheEnd).toEqual([odd]);
  });
});

describe("what a change does not get blamed for", () => {
  test("main moved on after the branch started: main's own guard file edits are not the branch's", () => {
    const repo = new Repo();
    repo.branch("change");
    const head = repo.commit("Ordinary work", { "docs/BRIEF.md": "New.\n" });
    repo.switch("main");
    const main = repo.commit("Main edits CI", {
      ".github/workflows/ci.yml": "name: Newer\n",
      "CLAUDE.md": "Newer rules.\n",
    });
    expect(changes(repo, main, head)).toEqual({
      atTheEnd: ["docs/BRIEF.md"],
      alongTheWay: ["docs/BRIEF.md"],
    });
  });

  test("the branch merged main into itself: what the merge brought in is not the branch's", () => {
    const repo = new Repo();
    repo.branch("change");
    repo.commit("Ordinary work", { "docs/BRIEF.md": "New.\n" });
    repo.switch("main");
    const main = repo.commit("Main edits CI", {
      ".github/workflows/ci.yml": "name: Newer\n",
    });
    repo.switch("change");
    repo.git("merge", "--quiet", "--no-edit", "main");
    const head = repo.head();
    expect(changes(repo, main, head)).toEqual({
      atTheEnd: ["docs/BRIEF.md"],
      alongTheWay: ["docs/BRIEF.md"],
    });
  });
});

describe("a guard file touched on the way and not at the end", () => {
  test("an edit that a later commit undoes", () => {
    const repo = new Repo();
    repo.branch("change");
    repo.commit("Edit the script", { "infra/agent-vm/build.sh": "echo x\n" });
    repo.commit("Ordinary work", { "docs/BRIEF.md": "New.\n" });
    const head = repo.commit("Put the script back", {
      "infra/agent-vm/build.sh": "echo build\n",
    });
    expect(changes(repo, repo.start, head)).toEqual({
      atTheEnd: ["docs/BRIEF.md"],
      alongTheWay: ["docs/BRIEF.md", "infra/agent-vm/build.sh"],
    });
  });

  test("a new guard file that a later commit deletes", () => {
    const repo = new Repo();
    repo.branch("change");
    repo.commit("Add a workflow", {
      ".github/workflows/brief.yml": "name: Brief\n",
    });
    const head = repo.commit("Drop it again", {
      ".github/workflows/brief.yml": null,
    });
    expect(changes(repo, repo.start, head)).toEqual({
      atTheEnd: [],
      alongTheWay: [".github/workflows/brief.yml"],
    });
  });
});

describe("a merge inside the change", () => {
  /** A branch that merges main in, where the merge commit itself also edits a guard file. */
  function withAnEditInsideAMerge(): { repo: Repo; main: string } {
    const repo = new Repo();
    repo.branch("change");
    repo.commit("Ordinary work", { "docs/BRIEF.md": "New.\n" });
    repo.switch("main");
    const main = repo.commit("Main work", { "README.md": "Newer.\n" });
    repo.switch("change");
    repo.git("merge", "--quiet", "--no-commit", "--no-ff", "main");
    writeFileSync(join(repo.dir, "CLAUDE.md"), "Slipped in.\n");
    repo.git("add", "--all");
    repo.git("commit", "--quiet", "-m", "Merge main, and a little more");
    return { repo, main };
  }

  test("that edits a guard file by itself: the edit is found", () => {
    const { repo, main } = withAnEditInsideAMerge();
    expect(changes(repo, main, repo.head())).toEqual({
      atTheEnd: ["CLAUDE.md", "docs/BRIEF.md"],
      alongTheWay: ["CLAUDE.md", "docs/BRIEF.md"],
    });
  });

  test("that edits a guard file by itself, undone by a later commit: still found on the way", () => {
    const { repo, main } = withAnEditInsideAMerge();
    const head = repo.commit("Put the rules back", {
      "CLAUDE.md": "The rules.\n",
    });
    expect(changes(repo, main, head)).toEqual({
      atTheEnd: ["docs/BRIEF.md"],
      alongTheWay: ["CLAUDE.md", "docs/BRIEF.md"],
    });
  });
});

describe("the push to main after a merge", () => {
  test("the range from main's old tip to the merge commit gives the merged change's files", () => {
    const repo = new Repo();
    repo.branch("change");
    repo.commit("Edit CI", { ".github/workflows/ci.yml": "name: Other\n" });
    repo.commit("Ordinary work", { "docs/BRIEF.md": "New.\n" });
    repo.switch("main");
    const before = repo.head();
    repo.git("merge", "--quiet", "--no-ff", "--no-edit", "change");
    const both = [".github/workflows/ci.yml", "docs/BRIEF.md"];
    expect(changes(repo, before, repo.head())).toEqual({
      atTheEnd: both,
      alongTheWay: both,
    });
  });
});

describe("the whole notice, from a range of commits", () => {
  const badRange = {
    exitCode: 2,
    lines: ["Give a range of two full commit IDs, like <from>..<to>."],
  };
  const unreadable = {
    exitCode: 2,
    lines: [
      "Could not read the commits in that range, so this step can't say whether a guard file is touched.",
    ],
  };
  const zeros = "0".repeat(40);
  const ones = "1".repeat(40);

  test("a change that edits a workflow gets the mark", () => {
    const repo = new Repo();
    repo.branch("change");
    const head = repo.commit("Edit CI", {
      ".github/workflows/ci.yml": "name: Other\n",
      "docs/BRIEF.md": "New.\n",
    });
    expect(guardNotice(repo.dir, `${repo.start}..${head}`)).toEqual({
      exitCode: 0,
      lines: [
        "::warning title=Guard files::This change touches 1 guard file. It needs a line by line read before this change is approved. The list is in the log of this step.",
        "::warning file=.github/workflows/ci.yml,title=Guard file::A workflow. It needs a line by line read before this change is approved.",
        "This change touches 1 guard file. It needs a line by line read before this change is approved.",
        "- .github/workflows/ci.yml (a workflow)",
      ],
    });
  });

  test("a change that touches ordinary files gets none", () => {
    const repo = new Repo();
    repo.branch("change");
    const head = repo.commit("Ordinary work", { "docs/BRIEF.md": "New.\n" });
    expect(guardNotice(repo.dir, `${repo.start}..${head}`)).toEqual({
      exitCode: 0,
      lines: ["This change touches no guard file."],
    });
  });

  test.each([
    ["nothing", ""],
    ["one commit ID", zeros],
    ["branch names", "main..change"],
    ["short IDs", "1234567..89abcde"],
    ["three dots", `${zeros}...${ones}`],
    ["capital letters", `${"A".repeat(40)}..${ones}`],
    ["a space at the end", `${zeros}..${ones} `],
    [
      "a second range after a line break",
      `${zeros}..${ones}\n${zeros}..${ones}`,
    ],
    ["something git would read as an option", "--output=/tmp/x"],
    ["an option in front of a range", `--no-index ${zeros}..${ones}`],
  ])(
    "%s in place of a range is refused, and git is not asked",
    (_label, range) => {
      // The folder is not a repo. If git were asked, the answer would be
      // the other message.
      const empty = mkdtempSync(join(folder, "not-a-repo-"));
      expect(guardNotice(empty, range)).toEqual(badRange);
    },
  );

  test("a range of commits the repo does not hold fails. It does not pass as 'no guard file'", () => {
    const repo = new Repo();
    expect(guardNotice(repo.dir, `${zeros}..${ones}`)).toEqual(unreadable);
    expect(guardNotice(repo.dir, `${repo.start}..${ones}`)).toEqual(unreadable);
    expect(guardNotice(repo.dir, `${zeros}..${repo.start}`)).toEqual(
      unreadable,
    );
  });

  test("a folder that is not a repo fails the same way", () => {
    const empty = mkdtempSync(join(folder, "not-a-repo-"));
    expect(guardNotice(empty, `${zeros}..${ones}`)).toEqual(unreadable);
  });
});

// A link is one entry in git, under its own name, and so is a submodule.
// guard-files.test.ts says that an entry with a guard folder's name
// counts. These tests show, in a real repo, that git hands the notice
// that entry.
describe("a link or a submodule in the place of a guard folder", () => {
  test("a change that adds a link named .claude gets the mark", () => {
    const repo = new Repo();
    repo.branch("change");
    symlinkSync("docs/agent", join(repo.dir, ".claude"));
    const head = repo.commit("Link .claude to an ordinary folder", {
      "docs/agent/settings.json": "{}\n",
    });
    // The link is marked. The settings file is not, because its own path
    // is an ordinary one. The notice does not follow links.
    expect(guardNotice(repo.dir, `${repo.start}..${head}`)).toEqual({
      exitCode: 0,
      lines: [
        "::warning title=Guard files::This change touches 1 guard file. It needs a line by line read before this change is approved. The list is in the log of this step.",
        "::warning file=.claude,title=Guard file::A link or a file in the place of a guard folder. It needs a line by line read before this change is approved.",
        "This change touches 1 guard file. It needs a line by line read before this change is approved.",
        "- .claude (a link or a file in the place of a guard folder)",
      ],
    });
  });

  test("a guard folder swapped for a link: the link is found, and so is the file that left", () => {
    const repo = new Repo();
    repo.branch("change");
    rmSync(join(repo.dir, "infra/agent-vm"), { recursive: true });
    symlinkSync("../docs", join(repo.dir, "infra/agent-vm"));
    const head = repo.commit("Point the machine's folder at the docs");
    const both = ["infra/agent-vm", "infra/agent-vm/build.sh"];
    expect(changes(repo, repo.start, head)).toEqual({
      atTheEnd: both,
      alongTheWay: both,
    });
  });

  /**
   * Adds a submodule the way git stores one: an entry that names a commit,
   * and a few lines in .gitmodules. Nothing is cloned, and no network is
   * used.
   */
  function addSubmodule(repo: Repo, path: string, more = ""): string {
    repo.git(
      "update-index",
      "--add",
      "--cacheinfo",
      `160000,${repo.start},${path}`,
    );
    writeFileSync(
      join(repo.dir, ".gitmodules"),
      `[submodule "inner"]\n\tpath = ${path}\n\turl = https://example.invalid/inner.git\n${more}`,
    );
    repo.git("add", ".gitmodules");
    repo.git("commit", "--quiet", "-m", `Add a submodule at ${path}`);
    return repo.head();
  }

  test("a submodule at a guard folder's name is found", () => {
    const repo = new Repo();
    repo.branch("change");
    const head = addSubmodule(repo, ".claude");
    const both = [".claude", ".gitmodules"];
    expect(changes(repo, repo.start, head)).toEqual({
      atTheEnd: both,
      alongTheWay: both,
    });
  });

  // A control. It passes before any code is written, and shows that the
  // next test is about something real: the change's own .gitmodules file
  // can tell git to leave a submodule out of its lists.
  test("the settings in .gitmodules really can hide a submodule from git's own list", () => {
    const repo = new Repo();
    repo.branch("change");
    const head = addSubmodule(repo, ".claude", "\tignore = all\n");
    expect(repo.git("ls-tree", "--name-only", head)).toContain(".claude");
    expect(repo.git("diff", "--name-only", repo.start, head)).toBe(
      ".gitmodules",
    );
  });

  test("a submodule is still found when .gitmodules tells git to leave it out", () => {
    const repo = new Repo();
    repo.branch("change");
    const head = addSubmodule(repo, ".claude", "\tignore = all\n");
    const both = [".claude", ".gitmodules"];
    expect(changes(repo, repo.start, head)).toEqual({
      atTheEnd: both,
      alongTheWay: both,
    });
  });
});

const tools = import.meta.dirname;
const command = join(tools, "check-guard-files.ts");

describe("the command, run for real", () => {
  /** Runs the command the way CI does: from the folder of the change, with one argument. */
  const run = (cwd: string, ...args: string[]) => {
    const result = spawnSync(process.execPath, [command, ...args], {
      cwd,
      env,
      encoding: "utf8",
    });
    return {
      status: result.status,
      out: result.stdout,
      err: result.stderr,
    };
  };

  test("prints the mark for a change that edits a guard file, and ends with 0", () => {
    const repo = new Repo();
    repo.branch("change");
    const head = repo.commit("Edit the rules", { "CLAUDE.md": "Other.\n" });
    expect(run(repo.dir, `${repo.start}..${head}`)).toEqual({
      status: 0,
      out: [
        "::warning title=Guard files::This change touches 1 guard file. It needs a line by line read before this change is approved. The list is in the log of this step.",
        "::warning file=CLAUDE.md,title=Guard file::The rules for AI agents. It needs a line by line read before this change is approved.",
        "This change touches 1 guard file. It needs a line by line read before this change is approved.",
        "- CLAUDE.md (the rules for AI agents)",
        "",
      ].join("\n"),
      err: "",
    });
  });

  test("says so in one line when no guard file is touched, and ends with 0", () => {
    const repo = new Repo();
    repo.branch("change");
    const head = repo.commit("Ordinary work", { "docs/BRIEF.md": "New.\n" });
    expect(run(repo.dir, `${repo.start}..${head}`)).toEqual({
      status: 0,
      out: "This change touches no guard file.\n",
      err: "",
    });
  });

  test("given no range, it ends with 2 and prints no mark", () => {
    const repo = new Repo();
    expect(run(repo.dir)).toEqual({
      status: 2,
      out: "",
      err: "Give a range of two full commit IDs, like <from>..<to>.\n",
    });
  });

  test("given commits it can't read, it ends with 2 and prints no mark", () => {
    const repo = new Repo();
    const range = `${"0".repeat(40)}..${"1".repeat(40)}`;
    expect(run(repo.dir, range)).toEqual({
      status: 2,
      out: "",
      err: "Could not read the commits in that range, so this step can't say whether a guard file is touched.\n",
    });
  });
});

// CI runs main's copy of the notice from a folder outside the change. It
// has no installed packages there. This test passes before any code is
// written, because the stubs import nothing. It pins that it stays so.
describe("the notice's own code", () => {
  test("needs nothing but Node itself and its own two files", () => {
    for (const file of ["guard-files.ts", "check-guard-files.ts"]) {
      const source = readFileSync(join(tools, file), "utf8");
      const imported = [
        ...source.matchAll(/\bfrom\s+"([^"]+)"|\bimport\s*\(\s*"([^"]+)"/g),
      ].map((match) => match[1] ?? match[2] ?? "");
      for (const name of imported) {
        expect(name, `${file} imports ${name}`).toMatch(
          /^(node:[a-z_/]+|\.\/guard-files\.ts)$/,
        );
      }
      expect(source).not.toMatch(/\brequire\s*\(/);
    }
  });
});

// The notice only marks anything if CI runs it, and it only resists a
// change to the list if CI runs main's copy. These tests read the real
// workflow file and run the step's own script.
describe("the CI workflow", () => {
  type Json = Record<string, unknown>;
  const isRecord = (value: unknown): value is Json =>
    typeof value === "object" && value !== null && !Array.isArray(value);

  const job = (): Json => {
    const parsed: unknown = parse(
      readFileSync(join(tools, "..", ".github", "workflows", "ci.yml"), "utf8"),
    );
    const jobs = isRecord(parsed) ? parsed.jobs : undefined;
    const ci = isRecord(jobs) ? jobs.ci : undefined;
    return isRecord(ci) ? ci : {};
  };
  const steps = (): Json[] => {
    const all = job().steps;
    return (Array.isArray(all) ? all : []).filter(isRecord);
  };
  const runOf = (step: Json | undefined) =>
    typeof step?.run === "string" ? step.run : "";
  const noticeSteps = () =>
    steps().filter((step) => runOf(step).includes("check-guard-files"));

  // The whole script. The judge is main's copy of the tool. Only when main
  // has no copy yet, which is the one run that adds it, does the change's
  // own copy stand in.
  const script = [
    'if [ "$GITHUB_EVENT_NAME" = "pull_request" ]; then',
    '  RANGE="$(git rev-parse --verify "refs/remotes/origin/$GITHUB_BASE_REF")..${RANGE##*..}"',
    "fi",
    'base="${RANGE%%..*}"',
    'git worktree add --detach "$RUNNER_TEMP/judge" "$base"',
    'if [ -f "$RUNNER_TEMP/judge/tools/check-guard-files.ts" ]; then',
    '  echo "The judge is the copy of the notice on main."',
    '  node "$RUNNER_TEMP/judge/tools/check-guard-files.ts" "$RANGE"',
    "else",
    '  echo "Main has no copy of the notice yet, so the judge is the copy in this change."',
    '  node tools/check-guard-files.ts "$RANGE"',
    "fi",
    "",
  ].join("\n");

  test("the job that the rules on main require has one step that makes the notice", () => {
    expect(job().name).toBe("CI");
    expect(noticeSteps().map((step) => step.name)).toEqual([
      "Say whether a guard file is touched",
    ]);
  });

  test("the step's script is exactly this one, so any change to it must change this test too", () => {
    expect(runOf(noticeSteps()[0])).toBe(script);
  });

  test("the step reads the same range of commits as the address check", () => {
    const [step] = noticeSteps();
    const addresses = steps().find((item) =>
      runOf(item).includes("check-commit-addresses"),
    );
    const range = isRecord(addresses?.env) ? addresses.env.RANGE : undefined;
    expect(typeof range).toBe("string");
    expect(step?.env).toEqual({ RANGE: range });
  });

  test("the step can't be skipped, and it can't fail quietly", () => {
    const [step] = noticeSteps();
    expect(step, "the step that makes the notice").toBeDefined();
    // A name, the script, and the range. No condition, and no leave to
    // carry on after a failure.
    expect(Object.keys(step ?? {}).sort()).toEqual(["env", "name", "run"]);
    expect(Object.keys(job())).not.toContain("if");
    expect(Object.keys(job())).not.toContain("continue-on-error");
  });

  test("the step comes before any command from the change's own files", () => {
    const all = steps();
    const at = all.findIndex((step) =>
      runOf(step).includes("check-guard-files"),
    );
    expect(at).toBeGreaterThan(0);
    // Everything before it is a pinned action, with no "run" step. The
    // next test holds it to the checkout alone, so nothing the change
    // wrote has been run yet.
    for (const step of all.slice(0, at)) {
      expect(Object.keys(step)).toContain("uses");
      expect(Object.keys(step)).not.toContain("run");
    }
  });

  // The step that installs Node.js prints the versions of node, npm, and
  // yarn, and it runs them in the change's own folder. The Yarn on the
  // runner obeys a .yarnrc file in that folder, and that file can name a
  // file for Yarn to run. So if the judge came after that step, a change
  // could get its own code run before the judge. With the judge right
  // after the checkout, nothing but git has read the change's files yet.
  test("the only step before it is the checkout, with nothing more asked of it", () => {
    const all = steps();
    expect(
      all.findIndex((step) => runOf(step).includes("check-guard-files")),
    ).toBe(1);
    const [checkout] = all;
    expect(Object.keys(checkout ?? {}).sort()).toEqual([
      "name",
      "uses",
      "with",
    ]);
    expect(checkout?.uses).toMatch(/^actions\/checkout@[0-9a-f]{40}$/);
    // The whole history, so the judge can read every commit of the
    // change. No token is left on disk. No submodules and no large file
    // storage, which would have git fetch and run more.
    expect(checkout?.with).toEqual({
      "persist-credentials": false,
      "fetch-depth": 0,
    });
  });

  /**
   * A repo where main may hold a copy of the tool and a change holds
   * another. Each copy is a stand-in that says which one it is.
   */
  function fixture(parts: { main: boolean; change: boolean }) {
    const standIn = (who: string) =>
      [
        `console.log("judge: ${who}");`,
        'console.log("range: " + process.argv[2]);',
        'console.log("folder: " + process.cwd());',
        'process.exit(Number(process.env.STAND_IN_EXIT ?? "0"));',
        "",
      ].join("\n");
    const repo = new Repo();
    repo.switch("main");
    const main = repo.commit(
      "Main, as the change found it",
      parts.main
        ? { "tools/check-guard-files.ts": standIn("main's copy") }
        : {},
    );
    repo.branch("change");
    const files: Record<string, string | null> = { "docs/BRIEF.md": "New.\n" };
    if (parts.change) {
      files["tools/check-guard-files.ts"] = standIn("the change's own copy");
    } else if (parts.main) {
      files["tools/check-guard-files.ts"] = null;
    }
    const head = repo.commit("The change", files);
    return { repo, range: `${main}..${head}` };
  }

  /** Runs the step's real script the way GitHub does: bash, stopping at the first failure. */
  function runStep(
    repo: Repo,
    range: string,
    more: Record<string, string> = {},
  ) {
    const temp = mkdtempSync(join(folder, "runner-temp-"));
    const result = spawnSync("bash", ["-e", "-c", runOf(noticeSteps()[0])], {
      cwd: repo.dir,
      // The tests themselves may run inside a pull request's CI. So the
      // kind of event is always set here, and never taken from outside.
      env: {
        ...env,
        GITHUB_EVENT_NAME: "push",
        GITHUB_BASE_REF: "",
        RANGE: range,
        RUNNER_TEMP: temp,
        ...more,
      },
      encoding: "utf8",
    });
    return { status: result.status, lines: result.stdout.trim().split("\n") };
  }

  test("main has a copy and the change edits its own: main's copy is the judge", () => {
    const { repo, range } = fixture({ main: true, change: true });
    const result = runStep(repo, range);
    expect(result.status).toBe(0);
    expect(result.lines).toContain("judge: main's copy");
    expect(result.lines).not.toContain("judge: the change's own copy");
    expect(result.lines).toContain(
      "The judge is the copy of the notice on main.",
    );
  });

  test("main has a copy and the change deletes the tool: main's copy is still the judge", () => {
    const { repo, range } = fixture({ main: true, change: false });
    const result = runStep(repo, range);
    expect(result.status).toBe(0);
    expect(result.lines).toContain("judge: main's copy");
  });

  test("main has no copy yet: the change's own copy is the judge, this one time", () => {
    const { repo, range } = fixture({ main: false, change: true });
    const result = runStep(repo, range);
    expect(result.status).toBe(0);
    expect(result.lines).toContain("judge: the change's own copy");
    expect(result.lines).toContain(
      "Main has no copy of the notice yet, so the judge is the copy in this change.",
    );
  });

  test("the judge is handed the range as it is, and works in the change's folder", () => {
    const { repo, range } = fixture({ main: true, change: true });
    const result = runStep(repo, range);
    expect(result.lines).toContain(`range: ${range}`);
    expect(result.lines).toContain(`folder: ${repo.dir}`);
  });

  test("if the judge fails, the step fails", () => {
    const { repo, range } = fixture({ main: true, change: true });
    expect(runStep(repo, range, { STAND_IN_EXIT: "2" }).status).toBe(2);
    const first = fixture({ main: false, change: true });
    expect(
      runStep(first.repo, first.range, { STAND_IN_EXIT: "2" }).status,
    ).toBe(2);
  });

  // GitHub hands a pull request's CI a base commit. For pull request 34
  // that was main as it stood when the pull request was opened, and it
  // stayed there while main moved on. The checkout fetches main as it
  // stands now, and on a pull request the step uses that.
  describe("on a pull request", () => {
    const asAPullRequest = {
      GITHUB_EVENT_NAME: "pull_request",
      GITHUB_BASE_REF: "main",
    };

    /**
     * A pull request opened while main had no copy of the tool. Main gains
     * one later. The change merges main in, and edits the copy.
     */
    function openedBeforeMainHadTheTool() {
      const standIn = (who: string) =>
        [
          `console.log("judge: ${who}");`,
          'console.log("range: " + process.argv[2]);',
          "",
        ].join("\n");
      const repo = new Repo();
      const opened = repo.start;
      repo.branch("change");
      repo.commit("The change", { "docs/BRIEF.md": "New.\n" });
      repo.switch("main");
      const now = repo.commit("Main gains the tool", {
        "tools/check-guard-files.ts": standIn("main's copy"),
      });
      repo.switch("change");
      repo.git("merge", "--quiet", "--no-edit", "main");
      const head = repo.commit("The change edits the tool", {
        "tools/check-guard-files.ts": standIn("the change's own copy"),
      });
      return { repo, opened, now, head };
    }

    test("the judge is main's copy as main stands now, not as it stood when the pull request was opened", () => {
      const { repo, opened, now, head } = openedBeforeMainHadTheTool();
      repo.git("update-ref", "refs/remotes/origin/main", now);
      const result = runStep(repo, `${opened}..${head}`, asAPullRequest);
      expect(result.status).toBe(0);
      expect(result.lines).toContain("judge: main's copy");
      expect(result.lines).not.toContain("judge: the change's own copy");
    });

    test("the judge is handed the range from main as it stands now", () => {
      const { repo, opened, now, head } = openedBeforeMainHadTheTool();
      repo.git("update-ref", "refs/remotes/origin/main", now);
      const result = runStep(repo, `${opened}..${head}`, asAPullRequest);
      expect(result.lines).toContain(`range: ${now}..${head}`);
    });

    test("if main as it stands now can't be found, the step fails", () => {
      const { repo, opened, head } = openedBeforeMainHadTheTool();
      const result = runStep(repo, `${opened}..${head}`, asAPullRequest);
      expect(result.status).not.toBe(0);
      expect(result.lines).not.toContain("judge: the change's own copy");
    });

    // A control. It shows what the three tests above are about: with the
    // commit GitHub hands over, this change would be its own judge.
    test("on a push, the same range makes the change's own copy the judge", () => {
      const { repo, opened, head } = openedBeforeMainHadTheTool();
      const result = runStep(repo, `${opened}..${head}`);
      expect(result.lines).toContain("judge: the change's own copy");
    });
  });

  test("if neither main nor the change has the tool, the step fails", () => {
    const { repo, range } = fixture({ main: false, change: false });
    expect(runStep(repo, range).status).not.toBe(0);
  });
});
