import { execFileSync, spawnSync } from "node:child_process";
import {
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
import { checkShell, shellScriptsIn } from "./shell.ts";

// ShellCheck reads a shell script and reports common mistakes. CI has it
// read every shell script in the repo. The scripts in infra/agent-vm/ run
// on the owner's workstation with the owner's rights, so a mistake there
// costs more than most.
//
// These tests use the real ShellCheck and the real git. Every repo is
// made fresh in a temporary folder.

let folder = "";

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "shell-test-"));
});

afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
};

const clean = '#!/bin/sh\necho "A clean script."\n';
// ShellCheck's SC2086: a variable used without quotes.
const mistake = "#!/bin/sh\nrm $1\n";

/** A repo that tracks these files. A file is not committed, only added. */
function repoWith(files: Record<string, string>): string {
  const dir = mkdtempSync(join(folder, "repo-"));
  execFileSync("git", ["init", "--quiet"], { cwd: dir, env });
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  execFileSync("git", ["add", "--all"], { cwd: dir, env });
  return dir;
}

describe("which files are shell scripts", () => {
  test("a file whose name ends in .sh, in any folder", () => {
    const repo = repoWith({ "a.sh": clean, "deep/er/b.sh": clean });
    expect(shellScriptsIn(repo)).toEqual(["a.sh", "deep/er/b.sh"]);
  });

  test.each([
    "#!/bin/sh",
    "#!/bin/bash",
    "#!/usr/bin/env bash",
    "#!/usr/bin/env sh",
    "#!/bin/bash -e",
    "#! /bin/sh",
  ])("a file with no ending whose first line is %s", (first) => {
    const repo = repoWith({ "bin/tool": `${first}\necho ok\n` });
    expect(shellScriptsIn(repo)).toEqual(["bin/tool"]);
  });

  test("files that are not shell scripts", () => {
    const repo = repoWith({
      "README.md": "A readme.\n",
      "tool.ts": "export {};\n",
      "run.py": "#!/usr/bin/env python3\nprint(1)\n",
      "notes.txt": "The first line is plain.\n#!/bin/sh\n",
      "docs/shell.md": "How to write sh scripts.\n",
      "bin/bashful": "#!/usr/bin/env bashful\n",
      empty: "",
    });
    expect(shellScriptsIn(repo)).toEqual([]);
  });

  test("a file git does not track is left out", () => {
    const repo = repoWith({ "a.sh": clean });
    writeFileSync(join(repo, "not-added.sh"), mistake);
    expect(shellScriptsIn(repo)).toEqual(["a.sh"]);
  });

  test("a link is left out. It is not followed", () => {
    const repo = repoWith({ "a.sh": clean });
    symlinkSync("/etc/hostname", join(repo, "link.sh"));
    symlinkSync("a.sh", join(repo, "again.sh"));
    execFileSync("git", ["add", "--all"], { cwd: repo, env });
    expect(shellScriptsIn(repo)).toEqual(["a.sh"]);
  });

  test("a name with a space or a line break in it comes back as one name", () => {
    const repo = repoWith({ "my script.sh": clean, "two\nlines.sh": clean });
    expect(shellScriptsIn(repo)).toEqual(["my script.sh", "two\nlines.sh"]);
  });
});

describe("the check", () => {
  test("a repo with no shell script passes, and says so", () => {
    const repo = repoWith({ "README.md": "A readme.\n" });
    expect(checkShell(repo)).toEqual({
      exitCode: 0,
      lines: ["This repo holds no shell scripts."],
    });
  });

  test("clean scripts pass, and it lists what it read", () => {
    const repo = repoWith({ "a.sh": clean, "bin/tool": clean });
    expect(checkShell(repo)).toEqual({
      exitCode: 0,
      lines: [
        "ShellCheck read 2 shell scripts and found nothing.",
        "- a.sh",
        "- bin/tool",
      ],
    });
  });

  test("one clean script", () => {
    const repo = repoWith({ "a.sh": clean });
    expect(checkShell(repo).lines[0]).toBe(
      "ShellCheck read 1 shell script and found nothing.",
    );
  });

  test("a script with a mistake fails, and the finding names the file and the line", () => {
    const repo = repoWith({ "a.sh": clean, "bad.sh": mistake });
    const result = checkShell(repo);
    expect(result.exitCode).toBe(1);
    expect(result.lines.at(-1)).toBe(
      "ShellCheck found something in the shell scripts. Each line above names a file, a line, and a finding.",
    );
    const findings = result.lines.slice(0, -1);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatch(/^bad\.sh:2:\d+: \w+: .+ \[SC2086\]$/);
  });

  test("a mistake in a script with no ending is found too", () => {
    const repo = repoWith({ "bin/tool": mistake });
    const result = checkShell(repo);
    expect(result.exitCode).toBe(1);
    expect(result.lines[0]).toMatch(/^bin\/tool:2:\d+: .+ \[SC2086\]$/);
  });

  test("a file that a script loads from its own folder is read with it", () => {
    // Without that, ShellCheck can't know that the name is set, and it
    // can't follow the line that loads the file.
    const repo = repoWith({
      "scripts/config.sh": '#!/bin/sh\nexport NAME\nNAME="a name"\n',
      "scripts/main.sh":
        '#!/bin/sh\nhere=$(dirname "$0")\n. "$here/config.sh"\necho "$NAME"\n',
    });
    expect(checkShell(repo)).toEqual({
      exitCode: 0,
      lines: [
        "ShellCheck read 2 shell scripts and found nothing.",
        "- scripts/config.sh",
        "- scripts/main.sh",
      ],
    });
  });

  test("a file name that looks like an option is read as a file", () => {
    const repo = repoWith({ "--version.sh": mistake });
    const result = checkShell(repo);
    expect(result.exitCode).toBe(1);
    expect(result.lines[0]).toMatch(/^--version\.sh:2:\d+: .+ \[SC2086\]$/);
  });

  test("if ShellCheck can't be run, the check fails. It does not pass", () => {
    const repo = repoWith({ "a.sh": clean });
    expect(checkShell(repo, "no-such-shellcheck")).toEqual({
      exitCode: 2,
      lines: [
        "ShellCheck could not be run, so the shell scripts were not read.",
      ],
    });
  });

  test("a folder that is not a repo fails the same way. It does not pass as 'no shell scripts'", () => {
    const empty = mkdtempSync(join(folder, "not-a-repo-"));
    writeFileSync(join(empty, "bad.sh"), mistake);
    expect(checkShell(empty).exitCode).toBe(2);
  });
});

const tools = import.meta.dirname;
const top = join(tools, "..");

describe("this repo", () => {
  test("its shell scripts are found, the ones with no ending too", () => {
    const found = shellScriptsIn(top);
    expect(found).toContain("infra/agent-vm/build.sh");
    expect(found).toContain("infra/agent-vm/guest/provision.sh");
    expect(found).toContain("infra/agent-vm/guest/agent-setup");
    expect(found).toContain("tools/subset-fonts.sh");
    expect(found.filter((name) => name.includes("node_modules"))).toEqual([]);
  });

  // ShellCheck reads all 13 scripts in about 0.8 seconds on the agent's
  // machine. On GitHub's runner it took 2.2 to 4.1 seconds over 12 runs,
  // and 5.4 on #116 at c6a85fc, while every package's tests ran at once.
  // The time is the runner's, not ShellCheck's, so this one gets 20
  // seconds, as the real-shell tests did in #110 (direction/29).
  test("ShellCheck finds nothing in them", { timeout: 20_000 }, () => {
    const result = checkShell(top);
    expect(result.lines.slice(0, 1)).toEqual([
      `ShellCheck read ${String(shellScriptsIn(top).length)} shell scripts and found nothing.`,
    ]);
    expect(result.exitCode).toBe(0);
  });
});

describe("the command, run for real", () => {
  const run = (cwd: string) => {
    const result = spawnSync(
      process.execPath,
      [join(tools, "check-shell.ts")],
      { cwd, env, encoding: "utf8" },
    );
    return { status: result.status, out: result.stdout };
  };

  test("prints what it read and ends with 0", () => {
    const repo = repoWith({ "a.sh": clean });
    expect(run(repo)).toEqual({
      status: 0,
      out: "ShellCheck read 1 shell script and found nothing.\n- a.sh\n",
    });
  });

  test("ends with 1 when ShellCheck finds something", () => {
    const repo = repoWith({ "bad.sh": mistake });
    const result = run(repo);
    expect(result.status).toBe(1);
    expect(result.out).toContain("[SC2086]");
  });
});

describe("the CI workflow", () => {
  type Json = Record<string, unknown>;
  const isRecord = (value: unknown): value is Json =>
    typeof value === "object" && value !== null && !Array.isArray(value);

  const job = (): Json => {
    const parsed: unknown = parse(
      readFileSync(join(top, ".github", "workflows", "ci.yml"), "utf8"),
    );
    const jobs = isRecord(parsed) ? parsed.jobs : undefined;
    const ci = isRecord(jobs) ? jobs.ci : undefined;
    return isRecord(ci) ? ci : {};
  };
  const checkSteps = (): Json[] => {
    const { steps } = job();
    return (Array.isArray(steps) ? steps : [])
      .filter(isRecord)
      .filter((step) => step.run === "node tools/check-shell.ts");
  };

  test("the job that the rules on main require has one step that runs the check", () => {
    expect(job().name).toBe("CI");
    expect(checkSteps()).toHaveLength(1);
  });

  test("the step can't be skipped, and it can't fail quietly", () => {
    const [step] = checkSteps();
    expect(step, "the step that runs the check").toBeDefined();
    expect(Object.keys(step ?? {}).sort()).toEqual(["name", "run"]);
    expect(Object.keys(job())).not.toContain("if");
    expect(Object.keys(job())).not.toContain("continue-on-error");
  });
});
