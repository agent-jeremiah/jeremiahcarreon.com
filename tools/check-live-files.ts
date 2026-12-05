// Compares what a site serves with the list of hashes in a built package.
//
//   node tools/check-live-files.ts <SHA256SUMS file> <origin> [--header "Name: value"]
//
// The list is the file named SHA256SUMS inside the package. The origin is
// the site, such as https://jeremiahcarreon.com. A header given with
// --header is sent with every request. The deploy uses one to ask
// Cloudflare for a single version.
//
// It exits with 0 when every file matches, with 1 when something differs,
// and with 2 when it could not check.
//
// The rules are in live-files.ts.

import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { checkLiveFiles } from "./live-files.ts";
import { requestBytesWithin } from "./request.ts";

const USAGE =
  'Give the list of hashes and the site, like: node tools/check-live-files.ts SHA256SUMS https://example.com [--header "Name: value"]';

/** The headers named with --header. Undefined if one is not in shape. */
function headersFrom(rest: string[]): Record<string, string> | undefined {
  const headers: Record<string, string> = {};
  for (let at = 0; at < rest.length; at += 2) {
    const [flag, pair = ""] = rest.slice(at, at + 2);
    const colon = pair.indexOf(":");
    if (flag !== "--header" || colon < 1) return undefined;
    headers[pair.slice(0, colon).trim()] = pair.slice(colon + 1).trim();
  }
  return headers;
}

function listFrom(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

const [sumsFile, origin, ...rest] = process.argv.slice(2);
const headers = headersFrom(rest);
const sums = sumsFile === undefined ? undefined : listFrom(sumsFile);

if (sums === undefined || origin === undefined || headers === undefined) {
  console.error(USAGE);
  process.exitCode = 2;
} else {
  const result = await checkLiveFiles({
    sums,
    origin,
    headers,
    // Ten seconds for one whole answer.
    get: requestBytesWithin(10_000),
    wait: (milliseconds) => sleep(milliseconds),
  });
  for (const line of result.lines) console.log(line);
  process.exitCode = result.exitCode;
}
