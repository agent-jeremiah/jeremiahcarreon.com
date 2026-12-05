import { describe, expect, test } from "vitest";
import { describeRecords, type RecordFile } from "./records-info";

/** A record file the way Vite hands it over: a path from the importer. */
const file = (name: string, text: string): RecordFile => ({
  path: `../../../docs/adr/${name}`,
  text,
});

const record = (number: number, slug: string, title: string) =>
  file(
    `${String(number).padStart(4, "0")}-${slug}.md`,
    `# ${String(number)}. ${title}\n\nStatus: accepted.\n\n## Context\n\nSome words.\n`,
  );

describe("the list of decision records", () => {
  test("gives each record's number, title, and place in the repo", () => {
    expect(
      describeRecords([record(3, "the-rules-on-main", "The rules on main")]),
    ).toEqual([
      {
        number: 3,
        title: "The rules on main",
        file: "docs/adr/0003-the-rules-on-main.md",
      },
    ]);
  });

  test("is in number order, however the files arrive", () => {
    const found = describeRecords([
      record(21, "third", "Third"),
      record(2, "first", "First"),
      record(10, "second", "Second"),
    ]);
    expect(found.map((item) => item.number)).toEqual([2, 10, 21]);
    expect(found.map((item) => item.title)).toEqual([
      "First",
      "Second",
      "Third",
    ]);
  });

  test("may have gaps, because records land with their own pull requests", () => {
    const found = describeRecords([
      record(20, "a", "A"),
      record(21, "b", "B"),
      record(25, "c", "C"),
    ]);
    expect(found.map((item) => item.number)).toEqual([20, 21, 25]);
  });

  test("leaves out the folder's own README", () => {
    const found = describeRecords([
      file("README.md", "# Decision records\n\nOne short page each.\n"),
      record(1, "one", "One"),
    ]);
    expect(found.map((item) => item.number)).toEqual([1]);
  });

  test("keeps a title as it is written, with its commas and its quote marks", () => {
    const title = `I approve every change, and "I review the tests in detail"`;
    expect(describeRecords([record(8, "how-i-review", title)])[0].title).toBe(
      title,
    );
  });

  test("drops spaces left at the end of a heading", () => {
    const found = describeRecords([
      file("0006-spaces.md", "# 6. Spaces after the title  \t \n\nWords.\n"),
    ]);
    expect(found[0].title).toBe("Spaces after the title");
  });

  test("reads a file saved with Windows line ends", () => {
    const found = describeRecords([
      file("0004-windows.md", "# 4. Saved on Windows\r\n\r\nWords.\r\n"),
    ]);
    expect(found[0].title).toBe("Saved on Windows");
  });
});

describe("a record that can't be read stops the build", () => {
  test("a heading whose number is not the file's number", () => {
    expect(() =>
      describeRecords([
        file("0007-one-required-check.md", "# 8. One required check\n"),
      ]),
    ).toThrow(
      "docs/adr/0007-one-required-check.md: the heading says 8 and the file name says 7.",
    );
  });

  test("two files with the same number", () => {
    expect(() =>
      describeRecords([record(5, "one", "One"), record(5, "other", "Other")]),
    ).toThrow("Two decision records carry the number 5.");
  });

  test("a file name that is not four digits, a dash, and words", () => {
    for (const name of [
      "7-short-number.md",
      "0007_underscore.md",
      "0007-Capital.md",
      "notes.md",
      "0007-.md",
      "0007-two.words.md",
    ]) {
      expect(
        () => describeRecords([file(name, "# 7. A title\n")]),
        name,
      ).toThrow(
        `docs/adr/${name}: a record's file name is four digits, a dash, and words.`,
      );
    }
  });

  test("a first line that is not a heading with a number, a full stop, and a title", () => {
    for (const text of [
      "7. No hash mark\n",
      "## 7. Two hash marks\n",
      "# Seven. A word for the number\n",
      "# 7 No full stop\n",
      "\n# 7. A blank line first\n",
      "# 7.\n",
      "# 7.   \n",
      "# 07. A leading zero\n",
      "",
    ]) {
      expect(
        () => describeRecords([file("0007-a-record.md", text)]),
        JSON.stringify(text),
      ).toThrow(
        'docs/adr/0007-a-record.md: the first line has to read "# 7. " and then the title.',
      );
    }
  });

  test("a folder with no record in it", () => {
    expect(() => describeRecords([])).toThrow(
      "No decision record was found in docs/adr.",
    );
    expect(() =>
      describeRecords([file("README.md", "# Decision records\n")]),
    ).toThrow("No decision record was found in docs/adr.");
  });

  test("a file from some other folder", () => {
    expect(() =>
      describeRecords([
        { path: "../../../docs/0007-a-record.md", text: "# 7. A title\n" },
      ]),
    ).toThrow("../../../docs/0007-a-record.md is not in docs/adr.");
  });
});
