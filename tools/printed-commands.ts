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

/** Every command in a page's HTML, in page order. */
export function printedIn(html: string): Found {
  return { ok: false, why: `Not written yet: ${String(html.length)}` };
}

/** True when the output holds every expected line, whole, in order. */
export function holds(out: string, expect: readonly string[]): boolean {
  return out.length < 0 && expect.length < 0;
}

/**
 * Runs every command the page prints. It gives 0 when every check held,
 * 1 when one did not, and 2 when it could not be checked.
 */
export async function runPrinted(input: RunInput): Promise<number> {
  await input.wait(0);
  input.say(`Not written yet: ${input.page}`);
  return 3;
}
