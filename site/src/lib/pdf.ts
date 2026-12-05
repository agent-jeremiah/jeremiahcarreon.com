// Reads the facts of a PDF that the print step and the tests need: its
// pages, their size, the text on them, where their links go, and the
// document's properties.
//
// It reads the file the way software that reads resumes does, with
// Mozilla's pdf.js. A PDF holds letters at places on a page, and the
// reader puts the words back together from the gaps between them.

import { getDocument, VerbosityLevel } from "pdfjs-dist/legacy/build/pdf.mjs";

export interface PdfPage {
  /** The page's size in points. US Letter is 612 by 792. */
  width: number;
  height: number;
  /** The words on the page, in reading order, as software reads them. */
  text: string;
  /** Where the page's links go. */
  links: string[];
}

export interface PdfFacts {
  pages: PdfPage[];
  /** The document's properties, such as Title and Producer. */
  info: Record<string, unknown>;
  /** True when the file holds a second set of properties, as XMP. */
  hasXmp: boolean;
}

/** Reads a PDF's facts. A file that is not a PDF fails, and gives no empty answer. */
export async function readPdf(bytes: Uint8Array): Promise<PdfFacts> {
  // pdf.js takes the bytes it is handed for itself, so it gets a copy.
  const loading = getDocument({
    data: bytes.slice(),
    verbosity: VerbosityLevel.ERRORS,
    useSystemFonts: false,
  });
  try {
    let document;
    try {
      document = await loading.promise;
    } catch {
      throw new Error("That is not a PDF this tool can read.");
    }

    const pages: PdfPage[] = [];
    for (let number = 1; number <= document.numPages; number += 1) {
      const page = await document.getPage(number);
      const [left = 0, bottom = 0, right = 0, top = 0] = page.view;
      const content = await page.getTextContent();
      const text = content.items
        .map((item) =>
          "str" in item ? item.str + (item.hasEOL ? "\n" : "") : "",
        )
        .join("")
        .trim();
      const annotations = (await page.getAnnotations()) as {
        subtype?: unknown;
        url?: unknown;
        unsafeUrl?: unknown;
      }[];
      const links = annotations
        .filter((annotation) => annotation.subtype === "Link")
        .map((annotation) => annotation.url ?? annotation.unsafeUrl)
        .filter((url) => typeof url === "string");
      pages.push({ width: right - left, height: top - bottom, text, links });
    }

    const properties = await document.getMetadata();
    return {
      pages,
      info: properties.info as Record<string, unknown>,
      // pdf.js gives nothing here when the file has no such packet. Its
      // types say it always gives one.
      hasXmp: (properties.metadata as unknown) !== null,
    };
  } finally {
    await loading.destroy();
  }
}
