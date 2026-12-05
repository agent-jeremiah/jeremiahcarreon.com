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

const FOLDER = "docs/adr/";

/** Reads each record's number and title, in number order. */
export function describeRecords(files: RecordFile[]): DecisionRecord[] {
  const records: DecisionRecord[] = [];
  const seen = new Set<number>();
  for (const { path, text } of files) {
    const at = path.lastIndexOf(FOLDER);
    const name = path.slice(at + FOLDER.length);
    if (at === -1 || name.includes("/")) {
      throw new Error(`${path} is not in docs/adr.`);
    }
    if (name === "README.md") continue;
    const file = `${FOLDER}${name}`;
    const named = /^([0-9]{4})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.exec(name);
    if (named === null) {
      throw new Error(
        `${file}: a record's file name is four digits, a dash, and words.`,
      );
    }
    const number = Number(named[1]);
    const firstLine = text.split("\n", 1)[0].replace(/\r$/, "");
    const heading = /^# ([1-9][0-9]*)\. (\S.*)$/.exec(firstLine);
    if (heading === null) {
      throw new Error(
        `${file}: the first line has to read "# ${String(number)}. " and then the title.`,
      );
    }
    if (Number(heading[1]) !== number) {
      throw new Error(
        `${file}: the heading says ${heading[1]} and the file name says ${String(number)}.`,
      );
    }
    if (seen.has(number)) {
      throw new Error(
        `Two decision records carry the number ${String(number)}.`,
      );
    }
    seen.add(number);
    records.push({ number, title: heading[2].trimEnd(), file });
  }
  if (records.length === 0) {
    throw new Error("No decision record was found in docs/adr.");
  }
  return records.sort((a, b) => a.number - b.number);
}
