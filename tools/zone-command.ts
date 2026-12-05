// The zone command, as a function that is handed everything it uses.
//
// Not written yet. The tests in zone-command.test.ts say what it must do.

export interface CommandInput {
  /** The arguments after the command's name. */
  args: string[];
  /** The environment: the token and the zone's ID come from here. */
  env: Record<string, string | undefined>;
  /** Reads a file as text, or gives undefined. */
  readFile: (path: string) => string | undefined;
  fetchIt: typeof fetch;
  wait: (milliseconds: number) => Promise<void>;
  say: (line: string) => void;
}

/** Runs the command and gives its exit code. Not written yet. */
export function runZoneCommand(input: CommandInput): Promise<number> {
  input.say(`Not written yet (${String(input.args.length)}).`);
  return Promise.resolve(99);
}
