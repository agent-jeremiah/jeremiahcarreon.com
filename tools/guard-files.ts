// Says whether a change touches a file that guards the process, so that
// change gets the line by line read. CI runs it on every pull request.
//
// Not written yet. The tests in guard-files.test.ts and
// guard-files-git.test.ts say what it must do.

/** A file that guards the process, and why it does. */
export interface GuardFile {
  path: string;
  why: string;
}

/** What a range of commits changes. */
export interface Changes {
  /** The files that differ once the whole range is merged. */
  atTheEnd: string[];
  /** The files that any commit in the range changed, undone later or not. */
  alongTheWay: string[];
}

export interface Notice {
  /** 0: the notice was made. 2: it could not be. */
  exitCode: number;
  /** What to print. */
  lines: string[];
}

/** The guard files among these paths. Not written yet. */
export function guardFilesIn(paths: readonly string[]): GuardFile[] {
  return [{ path: `Not written yet (${String(paths.length)}).`, why: "" }];
}

/** The files a range of commits changes. Not written yet. */
export function changesIn(repo: string, range: string): Changes {
  const stub = `Not written yet (${repo}, ${range}).`;
  return { atTheEnd: [stub], alongTheWay: [stub] };
}

/** The notice for a set of changes. Not written yet. */
export function noticeFor(changes: Changes): Notice {
  return {
    exitCode: 99,
    lines: [`Not written yet (${String(changes.atTheEnd.length)}).`],
  };
}

/** The notice for a range of commits. Not written yet. */
export function guardNotice(repo: string, range: string): Notice {
  return { exitCode: 99, lines: [`Not written yet (${repo}, ${range}).`] };
}
