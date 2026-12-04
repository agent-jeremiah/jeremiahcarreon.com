// Checks that the rules live on the main branch match the rules file.
//
//   node tools/check-rules.ts
//
// It reads the live rules from GitHub's public API. Anyone can run it,
// with no login. It exits with 1 and lists the differences if there are
// any. A scheduled job runs it every day.
//
// The public API does not show who may bypass the rules. This check can't
// see that list.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compareRules } from "./rules.ts";

const repo = "jeremiahcarreon/jeremiahcarreon.com";
const api = `https://api.github.com/repos/${repo}`;

async function get(path: string): Promise<unknown> {
  const token = process.env.GITHUB_TOKEN;
  const response = await fetch(`${api}${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!response.ok) {
    throw new Error(`GitHub answered ${String(response.status)} for ${path}`);
  }
  return response.json();
}

const file: unknown = JSON.parse(
  readFileSync(
    join(import.meta.dirname, "..", ".github", "rulesets", "main.json"),
    "utf8",
  ),
);
const name =
  typeof file === "object" && file !== null && "name" in file
    ? String(file.name)
    : "";

// Find the ruleset by its name, then read it in full.
const list = await get("/rulesets");
const matches = (Array.isArray(list) ? list : []).filter(
  (item: unknown): item is { id: number } =>
    typeof item === "object" &&
    item !== null &&
    "name" in item &&
    item.name === name &&
    "id" in item &&
    typeof item.id === "number",
);
if (matches.length !== 1 || matches[0] === undefined) {
  console.error(
    `Expected one ruleset named "${name}" on GitHub. Found ${String(matches.length)}.`,
  );
  process.exit(1);
}

const live = await get(`/rulesets/${String(matches[0].id)}`);
const differences = compareRules(file, live);
if (differences.length > 0) {
  for (const difference of differences) console.error(difference);
  console.error("The live rules do not match .github/rulesets/main.json.");
  process.exit(1);
}
console.log("The live rules on main match .github/rulesets/main.json.");
