// What the resume has to be as a PDF, and the check the print step makes
// before it writes the file.
//
// Not written yet. The tests in resume-pdf.test.ts say what it must do.

import type { PdfFacts } from "./pdf";

export const resumePdf = {
  /** The page it is printed from. */
  page: "/resume",
  /** Where the file is served. */
  path: "/resume.pdf",
  /** I asked for two pages, with nothing cut. */
  pages: 2,
  /** US Letter, in points. */
  width: 612,
  height: 792,
};

/** What is wrong with a printed resume. An empty list means nothing. Not written yet. */
export function pdfProblems(facts: PdfFacts): string[] {
  return [`Not written yet (${String(facts.pages.length)}).`];
}
