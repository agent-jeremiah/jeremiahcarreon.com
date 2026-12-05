// Says whether a range of commits touches a file that guards the process.
// CI runs it on every pull request and on every push to main.
//
//   node tools/check-guard-files.ts <from commit>..<to commit>
//
// For each guard file it prints a command that puts a yellow note on the
// pull request, and it lists them all. It exits with 0 whenever it could
// tell, with a guard file or without one. It exits with 2 and says why if
// it could not read the commits.
//
// The list and the words are in guard-files.ts.

import { guardNotice } from "./guard-files.ts";

const notice = guardNotice(process.cwd(), process.argv[2] ?? "");
for (const line of notice.lines) {
  if (notice.exitCode === 0) console.log(line);
  else console.error(line);
}
process.exitCode = notice.exitCode;
