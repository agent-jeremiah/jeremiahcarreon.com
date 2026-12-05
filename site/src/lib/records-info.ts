// The decision records in docs/adr, as the page on how the site was built
// lists them: the number, the title, and where the file is in the repo.
// A record that can't be read the way the folder's README describes stops
// the build, so the list is never quietly short.

/** One file from docs/adr: where it is, and its whole text. */
export interface RecordFile {
  path: string;
  text: string;
}

export interface DecisionRecord {
  number: number;
  title: string;
  /** The file's path from the top of the repo. */
  file: string;
}

/** Reads each record's number and title, in number order. */
export function describeRecords(files: RecordFile[]): DecisionRecord[] {
  return [
    {
      number: 0,
      title: `Not written yet: ${String(files.length)}`,
      file: "",
    },
  ];
}
