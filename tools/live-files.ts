// Compares what a site serves with the list of hashes in a built package,
// file by file. The deploy runs it before a new version gets any traffic,
// and anyone can run it against the live site.
//
// Not written yet. The tests in live-files.test.ts say what it must do.

/** One request. It gives the status and the body as bytes, or fails if no answer came. */
export type GetBytes = (
  url: string,
  headers: Record<string, string>,
) => Promise<{ status: number; body: Uint8Array }>;

export interface LiveCheckInput {
  /** The list of hashes from the package, the file named SHA256SUMS. */
  sums: string;
  /** Where the site is served, such as https://jeremiahcarreon.com. */
  origin: string;
  /** Sent with every request. The deploy uses one to ask for a single version. */
  headers: Record<string, string>;
  get: GetBytes;
  /** Waits this many milliseconds between tries. */
  wait: (milliseconds: number) => Promise<void>;
}

export interface LiveCheckResult {
  /** 0: every file matches. 1: something differs. 2: it could not be checked. */
  exitCode: number;
  /** What to print. */
  lines: string[];
}

/** Where a file in the package is served. Not written yet. */
export function addressOf(path: string): string | undefined {
  return `Not written yet (${path}).`;
}

/** Compares the site with the list. Not written yet. */
export function checkLiveFiles(
  input: LiveCheckInput,
): Promise<LiveCheckResult> {
  return Promise.resolve({
    exitCode: 99,
    lines: [`Not written yet (${input.origin}).`],
  });
}
