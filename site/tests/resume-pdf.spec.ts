import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { readPdf } from "../src/lib/pdf";
import { EMAIL, PHONE, POSTAL, STREET, TEN_DIGITS } from "./private-shapes";

// The resume as a PDF is the resume page, printed by the same browser
// these tests use. It has one source, data/resume.json, like the other
// three formats. These tests read the built file back the way software
// that reads resumes would: its pages, its words, its links, and its
// properties.
//
// I asked for two pages, with nothing cut.

const dist = join(import.meta.dirname, "..", "dist");
const file = join(dist, "resume.pdf");
const dataFile = join(import.meta.dirname, "..", "..", "data", "resume.json");
const custom = "jeremiahcarreon.com";
const publicEmail = "me@jeremiahcarreon.com";

interface ResumeFile {
  basics: {
    name: string;
    label: string;
    email: string;
    url: string;
    summary: string;
    location: { city?: string; region: string };
    profiles: { network: string; url: string }[];
    custom?: Record<string, { availability?: string }>;
  };
  skills: {
    name: string;
    keywords: string[];
    custom?: Record<string, { note?: string }>;
  }[];
  work: { name: string; position: string; highlights: string[] }[];
  projects: {
    name: string;
    roles?: string[];
    summary?: string;
    highlights: string[];
  }[];
}

// Read inside each test, so each one fails or passes by itself.
const data = () => JSON.parse(readFileSync(dataFile, "utf8")) as ResumeFile;
const bytes = () =>
  existsSync(file) ? new Uint8Array(readFileSync(file)) : new Uint8Array();
const facts = () => readPdf(bytes());

/** Words as they are compared: one space between them, and no capitals. */
const words = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
/** A sentence without its bold marks. */
const plain = (text: string) => text.replaceAll("**", "");
/** Every word of the PDF, page after page. */
const allWords = async () =>
  words((await facts()).pages.map((page) => page.text).join("\n"));

test.describe("the resume as a PDF", () => {
  test("is served at /resume.pdf as a PDF, byte for byte as it was printed", async ({
    request,
  }) => {
    const response = await request.get("/resume.pdf");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("application/pdf");
    expect((await response.body()).equals(readFileSync(file))).toBe(true);
  });

  test("is two pages of US Letter", async () => {
    const { pages } = await facts();
    expect(pages.length).toBe(2);
    for (const page of pages) {
      expect(page.width).toBeCloseTo(612, 0);
      expect(page.height).toBeCloseTo(792, 0);
    }
  });

  test("opens with my name, my headline, and where I am", async () => {
    const { basics } = data();
    const availability = basics.custom?.[custom]?.availability;
    const place = [basics.location.city, basics.location.region]
      .filter((part) => part !== undefined)
      .join(", ");
    const first = words((await facts()).pages[0]?.text ?? "");
    expect(first).toContain(words(basics.name));
    expect(first).toContain(words(basics.label));
    expect(first).toContain(
      words(availability === undefined ? place : `${place} (${availability})`),
    );
  });

  test("carries the summary word for word", async () => {
    expect(await allWords()).toContain(words(plain(data().basics.summary)));
  });

  test("carries every highlight word for word, so nothing was cut to fit", async () => {
    const all = await allWords();
    const resume = data();
    const highlights = [...resume.work, ...resume.projects].flatMap(
      (entry) => entry.highlights,
    );
    expect(highlights.length).toBeGreaterThan(10);
    for (const highlight of highlights) {
      expect(all, highlight.slice(0, 40)).toContain(words(plain(highlight)));
    }
  });

  test("names every job, position, and project, with each project's role and note", async () => {
    const all = await allWords();
    const resume = data();
    for (const job of resume.work) {
      expect(all).toContain(words(job.name));
      expect(all).toContain(words(job.position));
    }
    expect(resume.projects.length).toBeGreaterThan(0);
    for (const project of resume.projects) {
      expect(all).toContain(words(project.name));
      for (const role of project.roles ?? []) {
        expect(all).toContain(words(role));
      }
      if (project.summary !== undefined) {
        expect(all).toContain(words(project.summary));
      }
    }
  });

  test("lists each skill group with its keywords, and its note in brackets", async () => {
    const all = await allWords();
    const { skills } = data();
    expect(skills.length).toBeGreaterThan(0);
    for (const skill of skills) {
      const note = skill.custom?.[custom]?.note;
      expect(all).toContain(words(skill.name));
      expect(all).toContain(
        words(
          skill.keywords.join(", ") + (note === undefined ? "" : ` (${note})`),
        ),
      );
    }
  });
});

// A PDF holds letters at places on a page, and software puts the words
// back together from the gaps. Letters that are spaced out on purpose
// come back as broken words. So do some pairs that are pulled together or
// pushed apart to look even.
test.describe("the PDF's words, as software reads them", () => {
  test("the small labels come out whole, each before what it labels", async () => {
    const first = words((await facts()).pages[0]?.text ?? "");
    expect(first.startsWith(`resume ${words(data().basics.name)}`)).toBe(true);
    expect(first).toContain(`contact ${publicEmail}`);
  });

  test("the section headings come out whole, in order", async () => {
    const all = await allWords();
    const at = [
      "summary",
      "core technical stack",
      "professional experience",
    ].map((heading) => all.indexOf(` ${heading} `));
    expect(at.every((index) => index > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  test("on paper, the page spaces out no letters and pulls no pairs together", async ({
    page,
  }) => {
    await page.goto("/resume");
    const styles = () =>
      page.evaluate(() =>
        [...document.querySelectorAll(".resume, .resume *")].map((element) => {
          const style = getComputedStyle(element);
          return `${style.letterSpacing} ${style.fontKerning}`;
        }),
      );
    // On screen the labels are spaced out. That is the look of the site.
    expect(new Set(await styles()).size).toBeGreaterThan(1);
    await page.emulateMedia({ media: "print" });
    const onPaper = await styles();
    expect(onPaper.length).toBeGreaterThan(50);
    expect([...new Set(onPaper)]).toEqual(["normal none"]);
  });

  // The headings are set narrow, and so is the space between their
  // words. At paper sizes two words nearly touched, in my first print.
  test("on paper, the headings get more room between their words than on screen", async ({
    page,
  }) => {
    await page.goto("/resume");
    /** Each heading's space between words, as a share of its type size. */
    const room = () =>
      page.evaluate(() =>
        [...document.querySelectorAll(".resume :is(h1, h2, h3, h4)")].map(
          (heading) => {
            const style = getComputedStyle(heading);
            const added =
              style.wordSpacing === "normal"
                ? 0
                : Number.parseFloat(style.wordSpacing);
            return added / Number.parseFloat(style.fontSize);
          },
        ),
      );
    const onScreen = await room();
    expect(onScreen.length).toBeGreaterThan(8);
    expect([...new Set(onScreen)]).toEqual([0]);
    await page.emulateMedia({ media: "print" });
    for (const share of await room()) expect(share).toBeCloseTo(0.12, 2);
  });

  test("every typeface in it carries a map from its shapes back to letters", () => {
    const raw = Buffer.from(bytes()).toString("latin1");
    const typefaces = raw.match(/\/Type \/Font\b(?!Descriptor)/g) ?? [];
    const maps = raw.match(/\/ToUnicode /g) ?? [];
    expect(typefaces.length).toBeGreaterThan(0);
    expect(maps.length).toBe(typefaces.length);
  });
});

// I asked for two pages, with nothing cut. So a resume that has grown to
// a third page stops the build. It is a thing to see and decide on.
test.describe("a resume that no longer fits two pages", () => {
  test("stops the print, says how many pages came out, and writes neither file", () => {
    const copy = mkdtempSync(join(tmpdir(), "print-test-"));
    try {
      cpSync(dist, copy, { recursive: true });
      rmSync(join(copy, "resume.pdf"));
      rmSync(join(copy, "link-preview.png"));
      rmSync(join(copy, "link-preview", "prior-authorization.png"));
      // The same page, with sixty more lines at its end.
      const page = readFileSync(join(copy, "resume.html"), "utf8");
      expect(page).toContain("</main>");
      writeFileSync(
        join(copy, "resume.html"),
        page.replace(
          "</main>",
          `${"<p>One more line that the resume did not have before.</p>".repeat(60)}</main>`,
        ),
      );
      const print = spawnSync(
        process.execPath,
        [join(import.meta.dirname, "..", "print.ts"), copy],
        { encoding: "utf8" },
      );
      expect(print.status).toBe(1);
      expect(print.stderr).toMatch(
        /^The resume came out as \d+ pages\. It should be 2\.\nSo no resume PDF was written\.\n$/,
      );
      expect(existsSync(join(copy, "resume.pdf"))).toBe(false);
      expect(existsSync(join(copy, "link-preview.png"))).toBe(false);
      expect(
        existsSync(join(copy, "link-preview", "prior-authorization.png")),
      ).toBe(false);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });

  test("the same folder, left as it was built, prints both files", () => {
    const copy = mkdtempSync(join(tmpdir(), "print-test-"));
    try {
      cpSync(dist, copy, { recursive: true });
      rmSync(join(copy, "resume.pdf"));
      rmSync(join(copy, "link-preview.png"));
      rmSync(join(copy, "link-preview", "prior-authorization.png"));
      const print = spawnSync(
        process.execPath,
        [join(import.meta.dirname, "..", "print.ts"), copy],
        { encoding: "utf8" },
      );
      expect(print.status).toBe(0);
      // A good run says what it printed, and nothing else. The library
      // that reads the PDF back warns that it can't draw. It is never
      // asked to draw, so that warning must not reach the log.
      expect(print.stderr).toBe("");
      expect(print.stdout).toMatch(
        /\nPrinted \/resume\.pdf: 2 pages of US Letter, \d+ bytes\.\n$/,
      );
      expect(existsSync(join(copy, "resume.pdf"))).toBe(true);
      expect(existsSync(join(copy, "link-preview.png"))).toBe(true);
      expect(
        existsSync(join(copy, "link-preview", "prior-authorization.png")),
      ).toBe(true);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });
});

test.describe("the PDF for someone who does not read it by eye", () => {
  test("it carries tags that say what each part is, and a list of its sections", () => {
    const raw = Buffer.from(bytes()).toString("latin1");
    // The tree of tags a screen reader walks, and the mark that says the
    // file has one.
    expect(raw).toContain("/StructTreeRoot");
    expect(raw).toMatch(/\/MarkInfo\s*<<\s*\/Type \/MarkInfo\s*\/Marked true/);
    // The outline: the sections, as a list a reader can jump through.
    expect(raw).toContain("/Type /Outlines");
  });

  test("it says which language it is in", async () => {
    expect((await facts()).info.Language).toBe("en");
  });
});

test.describe("the PDF's links", () => {
  test("go to my public address, this site, and my two profiles, and nowhere else", async () => {
    const { basics } = data();
    const { pages } = await facts();
    expect(pages.flatMap((page) => page.links).sort()).toEqual(
      [
        `mailto:${basics.email}`,
        new URL(basics.url).href,
        ...basics.profiles.map((profile) => profile.url),
      ].sort(),
    );
  });
});

// What must never appear: a phone number, any email address but the
// public one, a street address, and a postal code. privacy.spec.ts reads
// every text file of the built site. A PDF is not text, so it is read
// here, words and properties both, against the same patterns.
test.describe("what the PDF must not hold", () => {
  /** Each line of the PDF's words, and each property that is text. */
  const everyLine = async () => {
    const { pages, info } = await facts();
    return [
      ...pages.flatMap((page) => page.text.split("\n")),
      ...Object.values(info).filter((value) => typeof value === "string"),
    ];
  };

  test("its properties are a title, the program that made it, and two dates, and nothing about a person", async () => {
    const { info, hasXmp } = await facts();
    expect(info.Title).toBe(`${data().basics.name}, resume`);
    expect(info.Creator).toBe("Chromium");
    expect(String(info.Producer)).toMatch(/^Skia\/PDF m\d+$/);
    expect(String(info.CreationDate)).toMatch(/^D:\d{14}/);
    expect(String(info.ModDate)).toMatch(/^D:\d{14}/);
    expect(info.Language).toBe("en");
    // Nothing else that a person could have typed, and no second set of
    // properties.
    const typed = Object.entries(info)
      .filter(([, value]) => typeof value === "string")
      .map(([key]) => key)
      .sort();
    expect(typed).toEqual([
      "CreationDate",
      "Creator",
      "Language",
      "ModDate",
      "PDFFormatVersion",
      "Producer",
      "Title",
    ]);
    expect(hasXmp).toBe(false);
  });

  test("nothing shaped like a phone number, in its words or its properties", async () => {
    const lines = await everyLine();
    expect(lines.length).toBeGreaterThan(50);
    // The two dates are fourteen digits each, and they are held to their
    // own shape above.
    const checked = lines.filter((line) => !/^D:\d{14}/.test(line));
    expect(checked.filter((line) => PHONE.test(line))).toEqual([]);
    expect(checked.filter((line) => TEN_DIGITS.test(line))).toEqual([]);
  });

  test("nothing shaped like a street address or a postal code", async () => {
    const lines = await everyLine();
    expect(lines.filter((line) => STREET.test(line))).toEqual([]);
    expect(lines.filter((line) => POSTAL.test(line))).toEqual([]);
  });

  test("every email address in it is the public one, and the public one is there", async () => {
    const found = new Set(
      (await everyLine()).flatMap((line) => line.match(EMAIL) ?? []),
    );
    expect([...found]).toEqual([publicEmail]);
  });

  test("the raw file holds no email address either, outside its packed parts", () => {
    const raw = Buffer.from(bytes()).toString("latin1");
    expect(raw.length).toBeGreaterThan(1000);
    const found = new Set(raw.match(EMAIL) ?? []);
    found.delete(publicEmail);
    expect([...found]).toEqual([]);
  });
});

test.describe("where the site offers the PDF", () => {
  test("the resume page lists it first among the other formats", async ({
    page,
  }) => {
    await page.goto("/resume");
    const formats = page.getByRole("list", { name: "Other formats" });
    await expect(formats.getByRole("link")).toHaveText([
      "PDF",
      "Plain text",
      "JSON",
    ]);
    await expect(formats.getByRole("link", { name: "PDF" })).toHaveAttribute(
      "href",
      "/resume.pdf",
    );
  });

  test("the short version links to it", async ({ page }) => {
    await page.goto("/short");
    await expect(
      page.getByRole("link", { name: "Resume, as a PDF" }),
    ).toHaveAttribute("href", "/resume.pdf");
  });

  // Routine. A file this size goes through any mail system.
  test("it is under half a megabyte", () => {
    expect(bytes().length).toBeGreaterThan(10_000);
    expect(bytes().length).toBeLessThan(500_000);
  });
});
