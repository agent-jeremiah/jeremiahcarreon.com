// The six checks on the verify page: what each proves, what it doesn't,
// the command a visitor runs, and what that command prints when the check
// holds.
//
// A command is printed only when this build has something of that kind to
// check. A copy of the site that was not built from a merge on the main
// line has no package and no pull request, so four checks have no command
// there, and each says why.
//
// Every value that goes into a command is checked first. A value that
// could change what the command does stops the build.

export interface VerifyInput {
  /** Where the site is served, such as https://jeremiahcarreon.com. */
  site: string;
  /** The address of this site's repo on GitHub. */
  repo: string;
  /** The agent's account on GitHub. */
  agent: string;
  /** The commit the site was built from. */
  commit: string;
  /**
   * Set when the built commit is the merge of a pull request from the
   * agent's account, and the built files hold nothing but that commit.
   * `head` is the pull request's last commit, the merge's second parent.
   */
  merge: { number: number; head: string } | undefined;
  /** The owner's public signing key: one line, as in data/signing-key.pub. */
  signingKey: string;
  /** What the signed statement was signed for. */
  purpose: string;
  /** The text of the site's _headers file. */
  headersFile: string;
}

export type CheckId =
  "source" | "build" | "live-files" | "identity" | "review" | "headers";

export interface Check {
  id: CheckId;
  title: string;
  /** What the check proves. */
  proves: string;
  /** What it doesn't. */
  doesNot: string;
  /** The command, exactly as a visitor runs it. */
  command: string | undefined;
  /** The lines the command prints when the check holds, in order. */
  expect: string[];
  /** Why this build has no command for the check. */
  missing: string | undefined;
}

export interface KeyFacts {
  /** The kind of key, as ssh-keygen names it, such as ED25519. */
  kind: string;
  /** The key's SHA-256 fingerprint, as ssh-keygen prints it. */
  fingerprint: string;
}

/** The kind and the fingerprint of one public key line. */
export function keyFacts(publicKey: string): KeyFacts {
  return { kind: "Not written yet", fingerprint: String(publicKey.length) };
}

/** The headers the _headers file sets for every path, in the file's order. */
export function headersIn(headersFile: string): [string, string][] {
  return [["Not written yet", String(headersFile.length)]];
}

export interface BuiltFrom {
  /** The commit the site was built from. */
  commit: string;
  /** True when the built files hold changes that are not in that commit. */
  dirty: boolean;
  /** The newest commit on the main line, with its parents. */
  newest: { id: string; parents: string[] };
  /** The newest merged pull request from the agent, if the history is known. */
  lastMerged: { number: number; commit: string } | undefined;
}

/** The pull request a build is the merge of, with its last commit. */
export function mergeOf(
  built: BuiltFrom,
): { number: number; head: string } | undefined {
  return { number: -1, head: `Not written yet: ${built.commit}` };
}

/** The tools a visitor needs to run every command. */
export const TOOLS: readonly string[] = ["Not written yet"];

/** The six checks, in the page's order. */
export function describeChecks(input: VerifyInput): Check[] {
  return [
    {
      id: "source",
      title: `Not written yet: ${input.commit}`,
      proves: "",
      doesNot: "",
      command: undefined,
      expect: [],
      missing: undefined,
    },
  ];
}
