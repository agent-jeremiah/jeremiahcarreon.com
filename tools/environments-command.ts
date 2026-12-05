// The daily check of the environments and the release lock, as a function
// that is handed everything it uses. So the tests can run all of it
// against a stand-in for GitHub.
//
// environments.ts holds the rules. check-environments.ts runs this for
// real.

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

/** Runs the command and gives its exit code. */
export async function runEnvironmentsCommand(
  input: CommandInput,
): Promise<number> {
  await input.wait(0);
  input.say(`Not written yet: ${String(input.args.length)}`);
  return 3;
}
