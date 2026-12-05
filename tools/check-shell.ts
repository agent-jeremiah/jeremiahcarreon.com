// Has ShellCheck read every shell script in the repo. CI runs it on every
// pull request.
//
//   node tools/check-shell.ts
//
// It exits with 0 when ShellCheck finds nothing, and lists what was read.
// It exits with 1 and prints the findings when there are any. It exits
// with 2 if ShellCheck or git could not be run.
//
// Which files count, and how ShellCheck is run, is in shell.ts.

import { checkShell } from "./shell.ts";

const result = checkShell(process.cwd());
for (const line of result.lines) console.log(line);
process.exitCode = result.exitCode;
