// Holds the zone's settings at Cloudflare against infra/zone/settings.json.
//
//   node tools/check-zone.ts report    reads, and says what differs
//   node tools/check-zone.ts apply     also changes what differs
//
// It needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID in the
// environment. For the report, a token that can only read is enough.
//
// It exits with 0 when every setting is as the file says, with 1 when one
// differs or could not be changed, and with 2 when it could not check.
//
// The rules are in zone.ts.

import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { runZoneCommand } from "./zone-command.ts";

process.exitCode = await runZoneCommand({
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
  wait: (milliseconds) => sleep(milliseconds),
  say: (line) => {
    console.log(line);
  },
});
