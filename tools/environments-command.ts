// The daily check of the environments and the release lock, as a function
// that is handed everything it uses. So the tests can run all of it
// against a stand-in for GitHub.
//
// environments.ts holds the rules. check-environments.ts runs this for
// real.

import { join } from "node:path";
import { checkGuards, readWanted, type Ask } from "./environments.ts";
import { hideAddresses, hideValues } from "./hide-addresses.ts";

export interface CommandInput {
  /** The arguments after the command's name. It takes none. */
  args: string[];
  /** The environment. A token for GitHub's API may be in it. */
  env: Record<string, string | undefined>;
  /** Reads a file as text, or gives undefined. */
  readFile: (path: string) => string | undefined;
  fetchIt: typeof fetch;
  wait: (seconds: number) => Promise<void>;
  say: (line: string) => void;
}

const USAGE =
  "Run it with no arguments, like: node tools/check-environments.ts";

const FILE_NAME = "infra/github/environments.json";
const FILE = join(
  import.meta.dirname,
  "..",
  "infra",
  "github",
  "environments.json",
);

// The repo is written out, as in check-rules.ts. A copy of this repo that
// runs the job still asks about this one.
const API = "https://api.github.com/repos/jeremiahcarreon/jeremiahcarreon.com";

/** How long one answer may take, in milliseconds. */
const LIMIT = 20_000;

/** Why a request got no answer, in plain words. */
function reasonOf(error: unknown): string {
  if (error instanceof Error && error.name === "TimeoutError") {
    return `No answer came in ${String(LIMIT / 1000)} seconds.`;
  }
  // fetch itself says only "fetch failed". The real reason is one level
  // down, in `cause`. When a name leads to more than one address, the
  // reason for each address is one level further down.
  let reason = error instanceof Error ? error.message : String(error);
  let next: unknown = error instanceof Error ? error.cause : undefined;
  while (next instanceof Error) {
    if (next.message !== "") reason = next.message;
    const inner: unknown =
      next instanceof AggregateError ? next.errors[0] : undefined;
    next = inner ?? next.cause;
  }
  return `No answer came: ${reason}`;
}

/** Runs the command and gives its exit code. */
export async function runEnvironmentsCommand(
  input: CommandInput,
): Promise<number> {
  if (input.args.length > 0) {
    input.say(USAGE);
    return 2;
  }

  const text = input.readFile(FILE);
  const read =
    text === undefined
      ? {
          ok: false as const,
          why: "The file is not there, or it can't be opened.",
        }
      : readWanted(text);
  if (!read.ok) {
    input.say(`${FILE_NAME} can't be read: ${read.why}`);
    return 2;
  }

  // A job that holds no token gets an empty value, or none.
  let token = input.env.GITHUB_TOKEN ?? "";
  // A token is visible characters with no space. Node.js refuses any other
  // value as a header, and its refusal repeats the value. So such a token
  // is never sent, and never printed.
  if (token !== "" && !/^[\x21-\x7e]+$/.test(token)) {
    token = "";
    input.say(
      "The token this job holds is not in the form of one, so no question carried it.",
    );
  }

  /** One request. The body comes back as data, or as nothing when it is not JSON. */
  const get = async (path: string, withToken: boolean) => {
    try {
      const response = await input.fetchIt(`${API}${path}`, {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          ...(withToken ? { Authorization: `Bearer ${token}` } : {}),
        },
        // A redirect points at another address. This hands it back as the
        // answer it is, and does not go there. So the token can't either.
        redirect: "manual",
        // The limit covers the whole answer, the body too.
        signal: AbortSignal.timeout(LIMIT),
      });
      const sent = await response.text();
      let body: unknown;
      try {
        body = JSON.parse(sent);
      } catch {
        body = undefined;
      }
      return { status: response.status, body };
    } catch (error) {
      throw new Error(reasonOf(error), { cause: error });
    }
  };

  // The token is there because GitHub allows few questions an hour from
  // one address without one, and GitHub's machines share addresses. All
  // that this check reads is public. So when GitHub tells the token no,
  // or tells it there is no such thing, the same question is asked once
  // more with no token, and that answer is the one that counts.
  let askedAgain = 0;
  const ask: Ask = async (path) => {
    if (token === "") return get(path, false);
    const answer = await get(path, true);
    if (![401, 403, 404].includes(answer.status)) return answer;
    askedAgain += 1;
    return get(path, false);
  };

  // The log is public. The token never reaches it, and no email address
  // does. GitHub's runner reads "##[name]" anywhere in a line as an order
  // to itself, so a name that GitHub sends can't hold that either.
  const say = (line: string) => {
    input.say(
      hideAddresses(hideValues(line, { "the token": token })).replaceAll(
        "##[",
        "## [",
      ),
    );
  };

  const code = await checkGuards({
    wanted: read.wanted,
    ask,
    wait: input.wait,
    say,
  });

  // With no token, GitHub allows few questions an hour. So the log says
  // when the job had to go that way.
  if (askedAgain > 0) {
    say(
      `${String(askedAgain)} ${askedAgain === 1 ? "question was" : "questions were"} asked a second time with no token, because GitHub told this job's token no or not found.`,
    );
  }
  return code;
}
