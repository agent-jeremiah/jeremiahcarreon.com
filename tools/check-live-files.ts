// Compares what a site serves with the list of hashes in a built package.
//
//   node tools/check-live-files.ts <SHA256SUMS file> <origin> [--header "Name: value"]
//
// Not written yet. The tests in live-files.test.ts say what it must do.

import { checkLiveFiles } from "./live-files.ts";

const result = await checkLiveFiles({
  sums: "",
  origin: process.argv[3] ?? "",
  headers: {},
  get: () => Promise.reject(new Error("Not written yet.")),
  wait: () => Promise.resolve(),
});
for (const line of result.lines) console.log(line);
process.exitCode = result.exitCode;
