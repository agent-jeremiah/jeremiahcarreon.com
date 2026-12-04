// Asks GitHub whether it lists the key in data/signing-key.pub as a signing
// key for the owner's account. CI runs this on every pull request.
//
// Not written yet. The tests in signing-key.test.ts say what it must do.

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

/** Checks the key in the repo against GitHub's list. Not written yet. */
export function checkSigningKey(input: KeyCheckInput): Promise<KeyCheckResult> {
  return Promise.resolve({
    exitCode: 99,
    lines: [`Not written yet (${input.root}).`],
  });
}
