// Runs Lighthouse on the built home page, five times as a desktop and
// five times as a phone, and fails if the median score is under budget.
//
//   pnpm run build && pnpm run lighthouse
//
// The budgets are in the two lighthouserc files. A budget can be
// tightened. Never loosen one without asking the owner.
//
// It uses the same browser as the browser tests, so a score here and a
// score in CI come from the same version. Reports stay on this machine,
// in .lighthouseci. Nothing is uploaded.

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const env = { ...process.env, CHROME_PATH: chromium.executablePath() };
const reports = ".lighthouseci";

function lhci(command: string, screen: string): void {
  execFileSync(
    "pnpm",
    ["exec", "lhci", command, `--config=lighthouserc.${screen}.json`],
    { env, stdio: "inherit" },
  );
}

interface Report {
  categories: Record<string, { score: number }>;
}

/** Prints every run's score in each category, so the log holds the numbers. */
function printScores(): void {
  const runs = readdirSync(reports)
    .filter((name) => /^lhr-.*\.json$/.test(name))
    .map(
      (name) => JSON.parse(readFileSync(join(reports, name), "utf8")) as Report,
    );
  const first = runs.at(0);
  if (!first) throw new Error("Lighthouse wrote no reports.");
  for (const category of Object.keys(first.categories)) {
    const scores = runs
      .map((run) => Math.round(run.categories[category].score * 100))
      .sort((a, b) => a - b);
    console.log(`  ${category.padEnd(18)} ${scores.join(" ")}`);
  }
}

for (const screen of ["desktop", "mobile"]) {
  console.log(`\nLighthouse, ${screen}`);
  rmSync(reports, { recursive: true, force: true });
  lhci("collect", screen);
  printScores();
  lhci("assert", screen);
}
