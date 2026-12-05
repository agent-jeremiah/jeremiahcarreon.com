// Prints the commits the review gate has to ask about.
//
//   node tools/gate-range.ts          before a deploy
//   node tools/gate-range.ts --all    when the gate is run by hand
//
// Before a deploy, that is every commit on the main line after the last
// one that has a package. With --all, it is every commit after the first
// one. releases.ts says why.
//
// It prints the range alone, as <from>..<to>, which is the form
// check-review-gate.ts takes. The reason goes to standard error, so it
// shows in the job's log and stays out of the range.
//
// It reads the commit that is checked out, and the tags in this clone. It
// asks no server anything.

import { execFileSync } from "node:child_process";
import { gateRange } from "./releases.ts";

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== "--all")) {
  console.error("Give no argument, or --all.");
  process.exit(2);
}

function git(...gitArgs: string[]): string {
  return execFileSync("git", gitArgs, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
}

const lines = (output: string) =>
  output.split("\n").filter((line) => line !== "");

let line: string[];
const tags = new Map<string, string>();
try {
  // The main line: the commit that is checked out, then the first parent
  // of each commit, back to the first one.
  line = lines(git("rev-list", "--first-parent", "HEAD"));

  // Each tag with the commit it points at. A tag made with a message is
  // an object of its own, and the second ID is the commit behind it.
  const format = "%(refname:strip=2) %(objectname) %(*objectname)";
  for (const row of lines(
    git("for-each-ref", `--format=${format}`, "refs/tags"),
  )) {
    const [name, id, behind] = row.split(" ");
    if (name !== undefined && id !== undefined) {
      tags.set(name, behind === undefined || behind === "" ? id : behind);
    }
  }
} catch {
  console.error("git could not list the commits here.");
  process.exit(1);
}

try {
  const found = gateRange(
    line,
    tags,
    args[0] === "--all" ? "all" : "unpackaged",
  );
  console.error(found.why);
  console.log(found.range);
} catch {
  console.error("git could not list the commits here.");
  process.exit(1);
}
