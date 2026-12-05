// Reads the commands a page of the site prints, runs each one exactly as
// printed on a clean machine, and compares what it prints with the lines
// the page says to expect.
//
// The deploy runs this against the live site after each new version gets
// traffic. A visitor is told to paste these commands into a terminal, so
// they have to work for someone with no login and none of our files.
//
// Nothing here knows how to start a clean machine or fetch a page.
// run-printed-commands.ts hands those in. The tests hand in stand-ins.

/** One command a page prints, with the lines it says to expect. */
export interface Printed {
  /** The command's name on the page, such as "source". */
  id: string;
  /** The command, exactly as printed. */
  command: string;
  /** The lines it prints when its check holds, in order. */
  expect: string[];
}

export type Found =
  { ok: true; printed: Printed[] } | { ok: false; why: string };

/** What one run of a command gave. */
export interface Ran {
  code: number;
  out: string;
  err: string;
}

export interface RunInput {
  /** The page's address, such as https://jeremiahcarreon.com/verify. */
  page: string;
  /** How many commands the page has to print. */
  count: number;
  /** Fetches a page as HTML. It fails if no answer came. */
  get: (url: string) => Promise<{ status: number; body: string }>;
  /** Runs one command on the clean machine, in its one work folder. */
  run: (command: string) => Promise<Ran>;
  /**
   * A token for GitHub's API, for the clean machine. It is given only
   * after GitHub has refused a command's call three times for want of
   * one, and taken away again right after. Undefined when the job holds
   * no token.
   */
  token: { give: () => Promise<void>; take: () => Promise<void> } | undefined;
  wait: (seconds: number) => Promise<void>;
  /** Takes anything that must not be printed out of a line. */
  hide: (text: string) => string;
  say: (line: string) => void;
}

const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const BLOCK = /<pre\b[^>]*\bdata-(command|expect)="([^"]*)"[^>]*>/g;
const BAD_NAME =
  "A block on the page is named in a way this tool does not know.";

// The characters Astro writes as entities, and the same ones by number.
const ENTITIES = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
]);

/**
 * A block's text as a browser would show it. Undefined when it holds an
 * "&" that does not start a character this tool knows.
 */
function decoded(text: string): string | undefined {
  const unknown: string[] = [];
  const read = text.replace(
    /&(?:#x([0-9a-fA-F]{1,4})|#([0-9]{1,5})|([A-Za-z]+));|&/g,
    (whole, hex?: string, number?: string, name?: string) => {
      if (name !== undefined) {
        const character = ENTITIES.get(name);
        if (character !== undefined) return character;
      } else if (hex !== undefined || number !== undefined) {
        const code =
          hex !== undefined ? Number.parseInt(hex, 16) : Number(number);
        // Plain printable ASCII only. Nothing else belongs in a command.
        if (code >= 0x20 && code <= 0x7e) return String.fromCharCode(code);
      }
      unknown.push(whole);
      return whole;
    },
  );
  return unknown.length > 0 ? undefined : read;
}

/** Every command in a page's HTML, in page order. */
export function printedIn(html: string): Found {
  const refuse = (why: string): Found => ({ ok: false, why });
  const commands = new Map<string, string>();
  const expected = new Map<string, string[]>();

  for (const open of html.matchAll(BLOCK)) {
    const [tag, kind = "", id = ""] = open;
    const start = open.index + tag.length;
    const end = html.indexOf("</pre>", start);
    if (!NAME.test(id) || end === -1) return refuse(BAD_NAME);
    const what =
      kind === "command" ? `The command named ${id}` : `The lines named ${id}`;
    const s = kind === "command" ? "s" : "";

    // A browser drops a line break that comes right after the opening tag.
    let inside = html.slice(start, end).replace(/^\n/, "");
    // The code tag may carry attributes. The site's build gives every
    // element one, for its styles.
    const wrapped = /^<code\b[^>]*>([\s\S]*)<\/code>$/.exec(inside);
    if (wrapped !== null) inside = wrapped[1] ?? "";
    // Text is written with its "<" as an entity. So any "<" is markup.
    if (inside.includes("<")) {
      return refuse(`${what} hold${s} markup this tool does not know.`);
    }
    const text = decoded(inside);
    if (text === undefined) {
      return refuse(
        `${what} hold${s} an & that is not one of the characters this tool can read back.`,
      );
    }
    if (text.trim() === "") {
      return refuse(`${what} ${kind === "command" ? "is" : "are"} empty.`);
    }
    if (kind === "command") {
      if (commands.has(id)) {
        return refuse(`The page prints two commands named ${id}.`);
      }
      commands.set(id, text);
    } else {
      if (expected.has(id)) {
        return refuse(`The page prints two blocks of lines named ${id}.`);
      }
      // A line break at the very end adds no empty line to expect.
      expected.set(id, text.replace(/\n$/, "").split("\n"));
    }
  }

  for (const id of commands.keys()) {
    if (!expected.has(id)) {
      return refuse(`The command named ${id} has no block of lines to expect.`);
    }
  }
  for (const id of expected.keys()) {
    if (!commands.has(id)) {
      return refuse(`The lines named ${id} belong to no command.`);
    }
  }
  return {
    ok: true,
    printed: [...commands].map(([id, command]) => ({
      id,
      command,
      expect: expected.get(id) ?? [],
    })),
  };
}

/** True when the output holds every expected line, whole, in order. */
export function holds(out: string, expect: readonly string[]): boolean {
  // Nothing to expect proves nothing.
  if (expect.length === 0) return false;
  let at = 0;
  for (const line of out.split("\n")) {
    if (line === expect[at]) at += 1;
    if (at === expect.length) return true;
  }
  return false;
}

// Three tries to fetch the page, and three for each command.
const PAGE_WAITS = [5, 15];
const WAITS = [10, 30];

// GitHub's answer to a caller with no login, once too many calls have
// come from the caller's address.
const REFUSED_FOR_WANT_OF_A_LOGIN = /returned error: (?:403|429)\b/;
const GITHUB_API = "https://api.github.com/";

/**
 * Runs every command the page prints. It gives 0 when every check held,
 * 1 when one did not, and 2 when it could not be checked.
 */
export async function runPrinted(input: RunInput): Promise<number> {
  const { page, say, hide } = input;

  let body: string | undefined;
  for (let attempt = 0; attempt <= PAGE_WAITS.length; attempt += 1) {
    try {
      const answer = await input.get(page);
      if (answer.status === 200) {
        body = answer.body;
        break;
      }
      say(
        `Try ${String(attempt + 1)}: the page answered with the status ${String(answer.status)}.`,
      );
    } catch (error) {
      say(
        `Try ${String(attempt + 1)}: ${hide(error instanceof Error ? error.message : String(error))}`,
      );
    }
    const wait = PAGE_WAITS[attempt];
    if (wait !== undefined) await input.wait(wait);
  }
  if (body === undefined) {
    say(`The page ${page} gave no answer the tool could use, in three tries.`);
    return 2;
  }

  const found = printedIn(body);
  if (!found.ok) {
    say(found.why);
    return 2;
  }
  const { printed } = found;
  const total = String(printed.length);
  if (printed.length !== input.count) {
    say(
      `The page ${page} prints ${total} commands, and it has to print ${String(input.count)}.`,
    );
    return 1;
  }
  say(`The page ${page} prints ${total} commands.`);

  const failed: string[] = [];
  const neededToken: string[] = [];

  /** One run of a command, with what it printed put into the log. */
  const attemptOf = async (command: string, expect: string[]) => {
    const ran = await input.run(command);
    for (const line of ran.out.replace(/\n$/, "").split("\n")) {
      if (ran.out !== "") say(`  | ${hide(line)}`);
    }
    const held = ran.code === 0 && holds(ran.out, expect);
    if (!held) {
      for (const line of ran.err.replace(/\n$/, "").split("\n")) {
        if (ran.err !== "") say(`  ! ${hide(line)}`);
      }
    }
    return { ran, held };
  };

  for (const [at, { id, command, expect }] of printed.entries()) {
    say("");
    say(`${String(at + 1)} of ${total}: ${id}`);
    try {
      let last: Ran | undefined;
      let held = false;
      let tries = 0;
      for (let attempt = 0; attempt <= WAITS.length && !held; attempt += 1) {
        tries = attempt + 1;
        ({ ran: last, held } = await attemptOf(command, expect));
        const wait = WAITS[attempt];
        if (!held && wait !== undefined) {
          say(
            `  Try ${String(tries)} failed. Trying again in ${String(wait)} seconds.`,
          );
          await input.wait(wait);
        }
      }
      if (held) {
        say(
          `  It printed the lines the page says to expect${tries > 1 ? `, on try ${String(tries)}` : ""}.`,
        );
        continue;
      }
      // Three tries with no login have failed. If GitHub refused for want
      // of a login, and this job holds a token, the token gets one try.
      if (
        input.token !== undefined &&
        last !== undefined &&
        REFUSED_FOR_WANT_OF_A_LOGIN.test(last.err) &&
        command.includes(GITHUB_API)
      ) {
        say(
          "  GitHub refused a call that needs no login, because too many came from this machine's address. Trying once more with this job's token, for GitHub's API only.",
        );
        await input.token.give();
        try {
          ({ ran: last, held } = await attemptOf(command, expect));
        } finally {
          await input.token.take();
        }
        if (held) {
          neededToken.push(id);
          say(
            "  It printed the lines the page says to expect, with the token.",
          );
          continue;
        }
      }
      failed.push(id);
      if (last !== undefined && last.code !== 0) {
        say(`  FAILED. It ended with the status ${String(last.code)}.`);
      } else {
        say("  FAILED. It did not print the lines the page says to expect:");
        for (const line of expect) say(`  > ${line}`);
      }
    } catch (error) {
      say("");
      say(
        `The clean machine could not run a command: ${hide(error instanceof Error ? error.message : String(error))}`,
      );
      return 2;
    }
  }

  say("");
  if (failed.length > 0) {
    say(
      `${String(failed.length)} of ${total} commands failed: ${failed.join(", ")}.`,
    );
    return 1;
  }
  say(
    `All ${total} commands printed what the page says to expect.${
      neededToken.length > 0
        ? ` ${String(neededToken.length)} of them needed this job's token for GitHub's API: ${neededToken.join(", ")}.`
        : ""
    }`,
  );
  return 0;
}
