// Holds two of GitHub's settings for this repo against what they have to
// be. Neither is in a file GitHub reads, so neither can be reviewed in a
// pull request. A daily job asks GitHub about them.
//
// 1. Each environment that holds a secret lets only the main branch use
//    it. GitHub makes an environment by itself, with no rule at all, the
//    first time a job names one that is not there. So a missing
//    environment is as bad as an open one.
// 2. The newest published package is locked: its release can't be
//    changed or deleted.
//
// Nothing here knows how to reach GitHub. environments-command.ts hands
// that in, and the tests hand in a stand-in.

export interface Wanted {
  /** The one branch that may use each environment. */
  branch: string;
  environments: { name: string; why: string }[];
}

export type Read = { ok: true; wanted: Wanted } | { ok: false; why: string };

/** One question to GitHub about this repo. It fails if no answer came. */
export type Ask = (path: string) => Promise<{ status: number; body: unknown }>;

export interface GuardsInput {
  wanted: Wanted;
  ask: Ask;
  wait: (seconds: number) => Promise<void>;
  say: (line: string) => void;
}

/** Reads the file that lists the environments. */
export function readWanted(text: string): Read {
  return { ok: false, why: `Not written yet: ${String(text.length)}` };
}

/**
 * Asks GitHub about each environment and about the newest package. It
 * gives 0 when all is as it has to be, 1 when something is not, and 2
 * when GitHub could not be asked.
 */
export async function checkGuards(input: GuardsInput): Promise<number> {
  await input.wait(0);
  input.say(`Not written yet: ${input.wanted.branch}`);
  return 3;
}
