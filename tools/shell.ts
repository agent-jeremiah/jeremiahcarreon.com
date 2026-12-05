// Finds the shell scripts in the repo and has ShellCheck read them. CI
// runs it on every pull request, through check-shell.ts.
//
// Not written yet. The tests in shell.test.ts say what it must do.

export interface ShellResult {
  /** 0: nothing found. 1: ShellCheck found something. 2: it could not run. */
  exitCode: number;
  /** What to print. */
  lines: string[];
}

/** The tracked files that are shell scripts. Not written yet. */
export function shellScriptsIn(repo: string): string[] {
  return [`Not written yet (${repo}).`];
}

/** Has ShellCheck read every shell script. Not written yet. */
export function checkShell(repo: string, program = "shellcheck"): ShellResult {
  return { exitCode: 99, lines: [`Not written yet (${repo}, ${program}).`] };
}
