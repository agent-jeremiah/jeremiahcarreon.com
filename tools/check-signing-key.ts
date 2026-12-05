// Asks GitHub whether it lists the key in data/signing-key.pub as a signing
// key on the owner's account. CI runs it on every pull request and on
// every push to main.
//
//   node tools/check-signing-key.ts
//
// Anyone can run it, with no login. It exits with 0 on a clear yes from
// GitHub, with 1 on a clear no, and with 2 when it got no clear answer.
// It never passes without a clear yes.
//
// The rules are in signing-key.ts. This file only makes the real request
// and prints the result.

import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { requestWithin } from "./request.ts";
import { checkSigningKey } from "./signing-key.ts";

// A try that gets no full answer in ten seconds counts as no answer.
const LIMIT = 10_000;

const result = await checkSigningKey({
  root: join(import.meta.dirname, ".."),
  token: process.env.GITHUB_TOKEN,
  get: requestWithin(LIMIT),
  wait: (milliseconds) => sleep(milliseconds),
});

for (const line of result.lines) {
  if (result.exitCode === 0) console.log(line);
  else console.error(line);
}
process.exit(result.exitCode);
