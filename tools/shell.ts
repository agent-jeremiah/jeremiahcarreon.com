// Finds the shell scripts in the repo and has ShellCheck read them. CI
// runs it on every pull request, through check-shell.ts.
//
// ShellCheck only reads a script. It never runs one.

import { spawnSync } from "node:child_process";
import { closeSync, lstatSync, openSync, readSync } from "node:fs";
import { join } from "node:path";

export interface ShellResult {
  /** 0: nothing found. 1: ShellCheck found something. 2: it could not run. */
  exitCode: number;
  /** What to print. */
  lines: string[];
}

// A first line that names sh or bash, such as "#!/bin/sh",
// "#!/usr/bin/env bash", or "#!/bin/bash -e".
const SHELL_LINE = /^#!\s*(?:\S*\/)?(?:env\s+)?(?:\S*\/)?(?:sh|bash)(?:\s|$)/;

const BUFFER = 64 * 1024 * 1024;

/** The first line of a file, read from its first 256 bytes. */
function firstLine(path: string): string {
  const bytes = Buffer.alloc(256);
  const file = openSync(path, "r");
  try {
    const count = readSync(file, bytes, 0, bytes.length, 0);
    return bytes.subarray(0, count).toString("utf8").split("\n", 1)[0] ?? "";
  } finally {
    closeSync(file);
  }
}

/**
 * The files git tracks that are shell scripts: a name that ends in .sh,
 * or a first line that names sh or bash. It throws if git can't list the
 * files.
 */
export function shellScriptsIn(repo: string): string[] {
  const listed = spawnSync("git", ["ls-files", "-z"], {
    cwd: repo,
    encoding: "utf8",
    maxBuffer: BUFFER,
  });
  if (listed.status !== 0) throw new Error("git could not list the files.");
  return listed.stdout
    .split("\0")
    .filter((name) => name !== "")
    .filter((name) => {
      const path = join(repo, name);
      // A link is left out. What it points at is read under its own name,
      // if git tracks it.
      if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) return false;
      return name.endsWith(".sh") || SHELL_LINE.test(firstLine(path));
    })
    .sort();
}

const COULD_NOT_RUN = {
  exitCode: 2,
  lines: ["ShellCheck could not be run, so the shell scripts were not read."],
};

/** Has ShellCheck read every shell script in the repo. */
export function checkShell(repo: string, program = "shellcheck"): ShellResult {
  let scripts: string[];
  try {
    scripts = shellScriptsIn(repo);
  } catch {
    // A quiet pass here would look the same as "no shell scripts".
    return COULD_NOT_RUN;
  }
  if (scripts.length === 0) {
    return { exitCode: 0, lines: ["This repo holds no shell scripts."] };
  }

  // -x and --source-path: a file that a script loads from its own folder
  // is read with it. Without them ShellCheck can't follow that line.
  // -f gcc: one line for each finding.
  // --: a file name is never read as an option.
  const run = spawnSync(
    program,
    ["-x", "--source-path=SCRIPTDIR", "-f", "gcc", "--", ...scripts],
    { cwd: repo, encoding: "utf8", maxBuffer: BUFFER },
  );
  if (run.status === 0) {
    const count =
      scripts.length === 1
        ? "1 shell script"
        : `${String(scripts.length)} shell scripts`;
    return {
      exitCode: 0,
      lines: [
        `ShellCheck read ${count} and found nothing.`,
        ...scripts.map((name) => `- ${name}`),
      ],
    };
  }
  if (run.status === 1) {
    return {
      exitCode: 1,
      lines: [
        ...run.stdout.trimEnd().split("\n"),
        "ShellCheck found something in the shell scripts. Each line above names a file, a line, and a finding.",
      ],
    };
  }
  return COULD_NOT_RUN;
}
