// Has ShellCheck read every shell script in the repo. CI runs it on every
// pull request.
//
//   node tools/check-shell.ts
//
// Not written yet. The tests in shell.test.ts say what it must do.

import { checkShell } from "./shell.ts";

const result = checkShell(process.cwd());
for (const line of result.lines) console.log(line);
process.exitCode = result.exitCode;
