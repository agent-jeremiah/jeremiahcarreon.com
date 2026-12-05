// Asks GitHub whether it lists the key in data/signing-key.pub as a signing
// key for the owner's account. CI runs this on every pull request.
//
// Why: a pull request could swap the signed statement, its signature, and
// the key file all together, and every check inside the repo would still
// agree. Only the owner can add a key to his GitHub account, so this check
// asks the one place a pull request can't change.
//
// It passes only on a clear yes. If GitHub can't be reached, it tries
// three times and then fails.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkKeyIsListed, fingerprintOf } from "./proof.ts";

/** One request. It gives the status and the body, or fails if no answer came. */
export type Get = (
  url: string,
  headers: Record<string, string>,
) => Promise<{ status: number; body: string }>;

export interface KeyCheckInput {
  /** The top folder of the repo. The key is read from data/signing-key.pub in it. */
  root: string;
  /** Raises the number of calls GitHub allows in an hour. It reads public data only. */
  token: string | undefined;
  get: Get;
  /** Waits this many milliseconds between tries. */
  wait: (milliseconds: number) => Promise<void>;
}

export interface KeyCheckResult {
  /** 0: GitHub lists the key. 1: GitHub does not. 2: there was no clear answer. */
  exitCode: number;
  /** What to print. */
  lines: string[];
}

const ACCOUNT = "jeremiahcarreon";
const KEY_FILE = "data/signing-key.pub";

// GitHub sends at most 100 keys in one answer. This check reads one answer.
const PAGE = 100;
const ADDRESS = `https://api.github.com/users/${ACCOUNT}/ssh_signing_keys?per_page=${String(PAGE)}`;

// The waits between tries, in milliseconds. Two waits make three tries.
const WAITS = [2000, 4000];

const UNCLEAR = "Could not find out whether GitHub lists the key.";
const ONLY_YES = "This check passes only on a clear yes from GitHub.";

/** The keys in GitHub's answer. Anything but a list of keys is no answer. */
function keysIn(body: string): string[] | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return undefined;
  }
  if (!Array.isArray(parsed)) return undefined;
  const keys: string[] = [];
  for (const item of parsed as unknown[]) {
    if (
      typeof item !== "object" ||
      item === null ||
      !("key" in item) ||
      typeof item.key !== "string"
    ) {
      return undefined;
    }
    keys.push(item.key);
  }
  return keys;
}

/** Asks once. Gives the keys, or the reason there was no clear answer. */
async function ask(input: KeyCheckInput): Promise<string[] | string> {
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(input.token ? { Authorization: `Bearer ${input.token}` } : {}),
  };
  let answer: { status: number; body: string };
  try {
    answer = await input.get(ADDRESS, headers);
  } catch (error) {
    return `no answer. ${error instanceof Error ? error.message : String(error)}`;
  }
  if (answer.status !== 200) {
    return `GitHub answered ${String(answer.status)}.`;
  }
  return keysIn(answer.body) ?? "GitHub's answer was not a list of keys.";
}

/** Checks the key in the repo against GitHub's list. */
export async function checkSigningKey(
  input: KeyCheckInput,
): Promise<KeyCheckResult> {
  const file = join(input.root, "data", "signing-key.pub");
  if (!existsSync(file)) {
    return { exitCode: 2, lines: [`${KEY_FILE} is missing.`] };
  }
  const publicKey = readFileSync(file, "utf8");
  let fingerprint: string;
  try {
    fingerprint = fingerprintOf(publicKey);
  } catch {
    return {
      exitCode: 2,
      lines: [`${KEY_FILE} does not hold one public key.`],
    };
  }

  // One try with no wait before it, then one try after each wait.
  const reasons: string[] = [];
  for (const wait of [0, ...WAITS]) {
    if (wait > 0) await input.wait(wait);
    const answer = await ask(input);
    if (typeof answer === "string") {
      reasons.push(answer);
      continue;
    }

    // GitHub sent a list of keys. That is a clear answer, unless the list
    // is a full page that may go on.
    const problems = checkKeyIsListed(publicKey, answer);
    if (problems.length === 0) {
      return {
        exitCode: 0,
        lines: [
          `GitHub lists the key in ${KEY_FILE} as a signing key for ${ACCOUNT}.`,
          `Its fingerprint: ${fingerprint}`,
        ],
      };
    }
    if (answer.length >= PAGE) {
      return {
        exitCode: 2,
        lines: [
          UNCLEAR,
          `GitHub sent ${String(answer.length)} keys, which is a full page, and this key is not among them. There may be more, and this check reads one page.`,
          ONLY_YES,
        ],
      };
    }
    return {
      exitCode: 1,
      lines: [
        ...problems,
        `The key is the one in ${KEY_FILE}. Its fingerprint: ${fingerprint}`,
        `The account is https://github.com/${ACCOUNT}.`,
      ],
    };
  }

  return {
    exitCode: 2,
    lines: [
      UNCLEAR,
      ...reasons.map((reason, index) => `Try ${String(index + 1)}: ${reason}`),
      `${ONLY_YES} Run it again.`,
    ],
  };
}
