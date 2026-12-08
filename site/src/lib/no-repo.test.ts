import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, test } from "vitest";

// The repo may go private. No page and no build step may depend on it
// being public, or on its git history. So no file the build runs may run
// git, ask GitHub for anything, read what GitHub's CI sets, or name the
// repo. Tests and their fixtures are not part of the build.

const site = join(import.meta.dirname, "..", "..");

/** Every file under a folder, tests and their fixtures left out. */
function buildFiles(folder: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "fixtures") found.push(...buildFiles(path));
    } else if (!entry.name.endsWith(".test.ts")) {
      found.push(path);
    }
  }
  return found;
}

const FORBIDDEN: { what: string; pattern: RegExp }[] = [
  { what: "runs a program, such as git", pattern: /child_process/ },
  { what: "asks GitHub's API", pattern: /api\.github\.com/i },
  { what: "reads what GitHub's CI sets", pattern: /\bGITHUB_[A-Z_]+/ },
  { what: "names the repo", pattern: /jeremiahcarreon\/jeremiahcarreon\.com/i },
];

/** What is wrong with one file's text. */
const problemsIn = (text: string) =>
  FORBIDDEN.filter(({ pattern }) => pattern.test(text)).map(({ what }) => what);

describe("the build", () => {
  test("runs no git, asks GitHub nothing, and does not name the repo", () => {
    const files = [
      ...buildFiles(join(site, "src")),
      join(site, "astro.config.mjs"),
    ];
    expect(files.length).toBeGreaterThan(20);
    const found = files.flatMap((file) =>
      problemsIn(readFileSync(file, "utf8")).map(
        (what) => `${relative(site, file)} ${what}`,
      ),
    );
    expect(found).toEqual([]);
  });

  test("the scan finds each thing it looks for", () => {
    expect(
      problemsIn('import { execFileSync } from "node:child_process";'),
    ).toEqual(["runs a program, such as git"]);
    expect(problemsIn('fetch("https://api.github.com/repos/a/b")')).toEqual([
      "asks GitHub's API",
    ]);
    expect(problemsIn("process.env.GITHUB_RUN_ID")).toEqual([
      "reads what GitHub's CI sets",
    ]);
    expect(
      problemsIn('"https://github.com/jeremiahcarreon/jeremiahcarreon.com"'),
    ).toEqual(["names the repo"]);
    expect(problemsIn('"https://github.com/jeremiahcarreon"')).toEqual([]);
  });
});
