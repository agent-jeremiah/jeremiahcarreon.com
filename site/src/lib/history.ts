// The repo's history as the page on how the site was built shows it, read
// from git once, when the site is built. readMainLine asks git for the
// main line, and describeHistory in history-info.ts holds the rules.

import { profile } from "../data/profile";
import { describeHistory } from "./history-info";
import { readMainLine } from "./main-line";

/** The main line itself, newest commit first. */
export const mainLine = readMainLine(process.cwd());

export const history = describeHistory({
  ...mainLine,
  agent: profile.agent,
  repo: profile.repo,
});
