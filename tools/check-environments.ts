// Asks GitHub whether each environment that holds a secret still lets
// only main use it, and whether the newest published package is locked.
//
//   node tools/check-environments.ts
//
// Anyone can run it, with no login. All it reads is public. A scheduled
// job runs it every day. With GITHUB_TOKEN in the environment it sends
// that token, because GitHub allows few questions an hour without one.
//
// It exits with 0 when all is as it has to be, with 1 when something is
// not, and with 2 when GitHub could not be asked.
//
// infra/github/environments.json lists the environments. The rules are in
// environments.ts.

import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { runEnvironmentsCommand } from "./environments-command.ts";

process.exitCode = await runEnvironmentsCommand({
  args: process.argv.slice(2),
  env: process.env,
  readFile: (path) => {
    try {
      return readFileSync(path, "utf8");
    } catch {
      return undefined;
    }
  },
  fetchIt: fetch,
  wait: (seconds) => sleep(seconds * 1000),
  say: (line) => {
    console.log(line);
  },
});
