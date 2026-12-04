// Reads the build's facts from git and from the environment, once, when
// the site is built. describeBuild in build-info.ts holds the rules.

import { execFileSync } from "node:child_process";
import { profile } from "../data/profile";
import { describeBuild } from "./build-info";

function git(...args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

export const build = describeBuild({
  commit: git("rev-parse", "HEAD"),
  // Any change or new file that git doesn't ignore counts.
  dirty: git("status", "--porcelain") !== "",
  env: process.env,
  now: new Date(),
  repo: profile.repo,
});
