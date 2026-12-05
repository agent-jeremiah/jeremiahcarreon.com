import { describe, expect, test } from "vitest";
import type { PdfFacts, PdfPage } from "./pdf";
import { pdfProblems, resumePdf } from "./resume-pdf";

// The print step reads the resume PDF back before it writes it into the
// built site. A PDF that is not two Letter pages stops the build. I asked
// for two pages with nothing cut, so a third page is a failure to see,
// and not something to squeeze away.

const letter = (text = "Some words"): PdfPage => ({
  width: 612,
  height: 792,
  text,
  links: [],
});

const facts = (pages: PdfPage[]): PdfFacts => ({
  pages,
  info: {},
  hasXmp: false,
});

describe("what the resume has to be as a PDF", () => {
  test("two pages of US Letter, printed from the resume page, served next to it", () => {
    expect(resumePdf).toEqual({
      page: "/resume",
      path: "/resume.pdf",
      pages: 2,
      width: 612,
      height: 792,
    });
  });
});

describe("the check before the file is written", () => {
  test("two Letter pages with words on each: nothing is wrong", () => {
    expect(pdfProblems(facts([letter(), letter()]))).toEqual([]);
  });

  test.each([
    [0, "no pages"],
    [1, "1 page"],
    [3, "3 pages"],
    [4, "4 pages"],
  ])(
    "%d pages: it says how many came out, and how many it should be",
    (count, words) => {
      const pages = Array.from({ length: count }, () => letter());
      expect(pdfProblems(facts(pages))).toEqual([
        `The resume came out as ${words}. It should be 2.`,
      ]);
    },
  );

  test("a page of another size: it names the page and both sizes", () => {
    const a4: PdfPage = { ...letter(), width: 595, height: 842 };
    expect(pdfProblems(facts([letter(), a4]))).toEqual([
      "Page 2 is 595 by 842 points. US Letter is 612 by 792.",
    ]);
  });

  test.each([
    ["a little too wide", 620, 792],
    ["a little too narrow", 604, 792],
    ["a little too tall", 612, 800],
    ["a little too short", 612, 784],
  ])("a page that is %s is not Letter", (_label, width, height) => {
    const off: PdfPage = { ...letter(), width, height };
    expect(pdfProblems(facts([off, letter()]))).toEqual([
      `Page 1 is ${String(width)} by ${String(height)} points. US Letter is 612 by 792.`,
    ]);
  });

  test("a size that is off by less than a point is still Letter", () => {
    const close: PdfPage = { ...letter(), width: 612.2, height: 791.9 };
    expect(pdfProblems(facts([close, letter()]))).toEqual([]);
  });

  test("a page with no words on it: it names the page", () => {
    expect(pdfProblems(facts([letter(), letter("  \n ")]))).toEqual([
      "Page 2 has no words on it.",
    ]);
  });

  test("several things wrong at once are all listed", () => {
    const a4: PdfPage = { ...letter(""), width: 595, height: 842 };
    expect(pdfProblems(facts([a4, letter(), letter()]))).toEqual([
      "The resume came out as 3 pages. It should be 2.",
      "Page 1 is 595 by 842 points. US Letter is 612 by 792.",
      "Page 1 has no words on it.",
    ]);
  });
});
