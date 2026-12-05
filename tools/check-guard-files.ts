// Says whether a range of commits touches a file that guards the process.
// CI runs it on every pull request and on every push to main.
//
//   node tools/check-guard-files.ts <from commit>..<to commit>
//
// Not written yet. The tests in guard-files-git.test.ts say what it must
// do.

import { guardNotice } from "./guard-files.ts";

const notice = guardNotice(process.cwd(), process.argv[2] ?? "");
for (const line of notice.lines) console.log(line);
process.exit(notice.exitCode);
