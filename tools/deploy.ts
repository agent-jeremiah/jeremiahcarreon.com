// Sends a package to Cloudflare, and checks it before and after it gets
// traffic.
//
// Not written yet. The tests in deploy.test.ts say what it must do.

import type { GetBytes } from "./live-files.ts";

/** What one run of Cloudflare's tool, wrangler, gave back. */
export interface Ran {
  /** Its exit code. */
  code: number;
  /** Everything it printed. */
  out: string;
  /** What it printed on standard output alone. Its warnings are not in this. */
  stdout: string;
  /** What it wrote to its record file during this run. */
  record: string;
}

export interface DeployInput {
  /** The commit the package was built from. */
  commit: string;
  /** The list of hashes from the package, the file named SHA256SUMS. */
  sums: string;
  /** Where the site is served, such as https://jeremiahcarreon.com. */
  origin: string;
  /** Runs wrangler with these arguments. */
  wrangler: (args: string[]) => Promise<Ran>;
  /** One request to the site. */
  get: GetBytes;
  /** Waits this many seconds. */
  wait: (seconds: number) => Promise<void>;
  /** Prints one line. */
  say: (line: string) => void;
  /** How long to wait before each new try of a whole comparison, in seconds. */
  waits: readonly number[];
}

export type Found<T> = ({ ok: true } & T) | { ok: false; why: string };

/** The version that has all the traffic, from wrangler's answer. Not written yet. */
export function liveVersion(statusJson: string): Found<{ id: string }> {
  return { ok: false, why: `Not written yet (${String(statusJson.length)}).` };
}

/** The version an upload made, from wrangler's record of it. Not written yet. */
export function uploadedVersion(
  record: string,
): Found<{ id: string; worker: string }> {
  return { ok: false, why: `Not written yet (${String(record.length)}).` };
}

/**
 * Deploys the package. It ends with 0 when the new version is live and
 * matches, with 1 when it failed and the old version has all the traffic,
 * with 2 when it could not start, and with 3 when it failed and the old
 * version could not be put back. Not written yet.
 */
export function deploy(input: DeployInput): Promise<number> {
  input.say(`Not written yet (${input.commit}).`);
  return Promise.resolve(99);
}
