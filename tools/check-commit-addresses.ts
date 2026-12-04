// Checks the addresses in a range of commits. CI runs it on every pull
// request and on every push to main.
//
//   node tools/check-commit-addresses.ts <from commit>..<to commit>
//
// It exits with 1 and lists the problems if any commit breaks the rule.

import { execFileSync } from "node:child_process";
import { checkCommits, parseLog } from "./commit-addresses.ts";

const range = process.argv[2] ?? "";
if (!/^[0-9a-f]{40}\.\.[0-9a-f]{40}$/.test(range)) {
  console.error("Give a range of two full commit IDs, like <from>..<to>.");
  process.exit(2);
}

// Each field ends with a zero byte, and each commit with the byte 0x01.
// Neither can appear in an address or a message.
const format = "%H%x00%ae%x00%ce%x00%B%x00%x01";
const output = execFileSync("git", ["log", `--format=${format}`, range], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});

const commits = parseLog(output);
const problems = checkCommits(commits);
if (problems.length > 0) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}
console.log(
  `Checked ${String(commits.length)} commits. Every address is a GitHub noreply address.`,
);
