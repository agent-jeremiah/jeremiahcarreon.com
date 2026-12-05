import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, test } from "vitest";
import { readPdf } from "./pdf";

// The resume PDF is read back after it is printed, and again in the
// tests, the way software that reads resumes would read it. These tests
// show the reader on small PDFs written out here, byte by byte.

/** One page of a small PDF: its text, and where a link on it goes. */
interface Page {
  text: string;
  link?: string;
  size?: [number, number];
}

/**
 * A small PDF with these pages and properties. The file is written out in
 * full, with the table of offsets a reader uses to find each object.
 */
function pdfOf(pages: Page[], info: Record<string, string> = {}): Uint8Array {
  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };
  // 1 is the catalog and 2 is the list of pages. Both are filled in last.
  add("");
  add("");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const kids: number[] = [];
  for (const page of pages) {
    const stream = `BT /F1 24 Tf 72 700 Td (${page.text}) Tj ET`;
    const content = add(
      `<< /Length ${String(stream.length)} >>\nstream\n${stream}\nendstream`,
    );
    const annotations =
      page.link === undefined
        ? ""
        : ` /Annots [${String(
            add(
              `<< /Type /Annot /Subtype /Link /Rect [72 690 300 730] /Border [0 0 0] /A << /S /URI /URI (${page.link}) >> >>`,
            ),
          )} 0 R]`;
    const [width, height] = page.size ?? [612, 792];
    kids.push(
      add(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${String(width)} ${String(height)}] /Resources << /Font << /F1 ${String(font)} 0 R >> >> /Contents ${String(content)} 0 R${annotations} >>`,
      ),
    );
  }
  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[1] = `<< /Type /Pages /Kids [${kids.map((kid) => `${String(kid)} 0 R`).join(" ")}] /Count ${String(kids.length)} >>`;
  const infoAt =
    Object.keys(info).length === 0
      ? 0
      : add(
          `<< ${Object.entries(info)
            .map(([key, value]) => `/${key} (${value})`)
            .join(" ")} >>`,
        );

  let file = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(file.length);
    file += `${String(index + 1)} 0 obj\n${body}\nendobj\n`;
  });
  const table = file.length;
  file += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    file += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  file += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R${infoAt === 0 ? "" : ` /Info ${String(infoAt)} 0 R`} >>\nstartxref\n${String(table)}\n%%EOF\n`;
  return new TextEncoder().encode(file);
}

describe("reading a PDF's pages", () => {
  test("one page: its size and its words", async () => {
    const facts = await readPdf(pdfOf([{ text: "Hello there" }]));
    expect(facts.pages).toEqual([
      { width: 612, height: 792, text: "Hello there", links: [] },
    ]);
  });

  test("two pages, in order, each with its own words", async () => {
    const facts = await readPdf(
      pdfOf([{ text: "First page" }, { text: "Second page" }]),
    );
    expect(facts.pages.map((page) => page.text)).toEqual([
      "First page",
      "Second page",
    ]);
  });

  test("a page of another size is reported as it is", async () => {
    const facts = await readPdf(pdfOf([{ text: "A4", size: [595, 842] }]));
    expect(facts.pages[0]?.width).toBe(595);
    expect(facts.pages[0]?.height).toBe(842);
  });

  test("where each page's links go", async () => {
    const facts = await readPdf(
      pdfOf([
        { text: "Write to me", link: "mailto:someone@example.com" },
        { text: "No link here" },
        { text: "The site", link: "https://example.com/" },
      ]),
    );
    expect(facts.pages.map((page) => page.links)).toEqual([
      ["mailto:someone@example.com"],
      [],
      ["https://example.com/"],
    ]);
  });
});

describe("reading a PDF's properties", () => {
  test("the ones the file names, such as its title and who made it", async () => {
    const facts = await readPdf(
      pdfOf([{ text: "Hello" }], {
        Title: "A title",
        Author: "Someone",
        Producer: "A test",
      }),
    );
    expect(facts.info).toMatchObject({
      Title: "A title",
      Author: "Someone",
      Producer: "A test",
    });
  });

  test("a file that names none has no title and no author", async () => {
    const facts = await readPdf(pdfOf([{ text: "Hello" }]));
    expect(facts.info.Title).toBeUndefined();
    expect(facts.info.Author).toBeUndefined();
    expect(facts.hasXmp).toBe(false);
  });
});

// pdf.js looks for a drawing package when it loads, and warns three times
// that it found none. This reader only reads. On a fresh install, such as
// CI's, those warnings would be in every log that the print step and the
// tests write.
describe("what reading a PDF writes to the log", () => {
  test("nothing, in a program of its own that has loaded nothing before", () => {
    const reader = pathToFileURL(join(import.meta.dirname, "pdf.ts")).href;
    const program = [
      `import { readPdf } from ${JSON.stringify(reader)};`,
      'const bytes = Buffer.from(process.argv[1], "base64");',
      "const facts = await readPdf(new Uint8Array(bytes));",
      'console.log("pages: " + facts.pages.length + ", words: " + facts.pages[0].text);',
    ].join("\n");
    const pdf = Buffer.from(pdfOf([{ text: "Hello there" }])).toString(
      "base64",
    );
    const ran = spawnSync(
      process.execPath,
      ["--input-type=module", "--eval", program, pdf],
      { encoding: "utf8" },
    );
    expect(ran.stdout).toBe("pages: 1, words: Hello there\n");
    expect(ran.stderr).toBe("");
    expect(ran.status).toBe(0);
  });
});

describe("a file that is not a PDF", () => {
  test.each([
    ["nothing", new Uint8Array()],
    ["plain text", new TextEncoder().encode("This is not a PDF.")],
    ["a page of HTML", new TextEncoder().encode("<!doctype html><p>Hi</p>")],
  ])(
    "%s: reading it fails, and does not give an empty answer",
    async (_label, bytes) => {
      await expect(readPdf(bytes)).rejects.toThrow(
        "That is not a PDF this tool can read.",
      );
    },
  );
});
