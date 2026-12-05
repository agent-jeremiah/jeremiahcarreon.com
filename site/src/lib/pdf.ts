// Reads the facts of a PDF that the print step and the tests need: its
// pages, their size, the text on them, where their links go, and the
// document's properties.
//
// Not written yet. The tests in pdf.test.ts say what it must do.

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

/** Reads a PDF's facts. Not written yet. */
export function readPdf(bytes: Uint8Array): Promise<PdfFacts> {
  return Promise.reject(
    new Error(`Not written yet (${String(bytes.length)}).`),
  );
}
