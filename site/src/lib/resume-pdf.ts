// What the resume has to be as a PDF, and the check the print step makes
// before it writes the file.
//
// I asked for two pages, with nothing cut. So a third page stops the
// build. It is a thing to see and decide on, and not a thing for the
// styles to squeeze away.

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

const pagesAs = (count: number) =>
  count === 0 ? "no pages" : count === 1 ? "1 page" : `${String(count)} pages`;

/** A size in points, to one decimal place. */
const points = (size: number) => String(Math.round(size * 10) / 10);

/** What is wrong with a printed resume. An empty list means nothing. */
export function pdfProblems(facts: PdfFacts): string[] {
  const problems: string[] = [];
  if (facts.pages.length !== resumePdf.pages) {
    problems.push(
      `The resume came out as ${pagesAs(facts.pages.length)}. It should be ${String(resumePdf.pages)}.`,
    );
  }
  facts.pages.forEach((page, index) => {
    const number = String(index + 1);
    // A printer's rounding may put a size off by a fraction of a point.
    if (
      Math.abs(page.width - resumePdf.width) >= 1 ||
      Math.abs(page.height - resumePdf.height) >= 1
    ) {
      problems.push(
        `Page ${number} is ${points(page.width)} by ${points(page.height)} points. US Letter is ${String(resumePdf.width)} by ${String(resumePdf.height)}.`,
      );
    }
    if (page.text.trim() === "") {
      problems.push(`Page ${number} has no words on it.`);
    }
  });
  return problems;
}
