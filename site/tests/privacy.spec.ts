import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// The last line of defence for what must stay private. These tests read
// the built site, file by file, the way a visitor could.
//
// They use general patterns only. No private value is written here.

const dist = join(import.meta.dirname, "..", "dist");
const publicEmail = "me@jeremiahcarreon.com";
const resumeFiles = ["resume.html", "resume.txt", "resume.json"];

// Files a browser or a terminal would show as text. A file with no dot in
// its name, such as _headers, counts too.
const TEXT_FILE = /(\.(html|txt|json|xml|css|svg|js|mjs|map)|^[^.]+)$/;

// Ten digits in the shape of a phone number, with separators.
const PHONE = /(?<!\d)\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?!\d)/;
// Ten or eleven digits in a row. A commit ID or a CI run number can look
// like this, so it is only applied to the resume's own files.
const DIGIT_RUN = /(?<!\d)\d{10,11}(?!\d)/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/** Every text file in the built site, as a path from its root. */
function textFiles(folder = ""): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(join(dist, folder), {
    withFileTypes: true,
  })) {
    const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
    if (entry.isDirectory()) found.push(...textFiles(path));
    else if (TEXT_FILE.test(entry.name)) found.push(path);
  }
  return found.sort();
}

const read = (path: string) => readFileSync(join(dist, path), "utf8");

/** The files, of those given, whose text matches the pattern. */
function filesMatching(paths: string[], pattern: RegExp): string[] {
  return paths.filter((path) => pattern.test(read(path)));
}

test.describe("the scan itself", () => {
  test("finds a phone number in each common shape", () => {
    for (const planted of [
      "555-010-0142",
      "555.010.0142",
      "555 010 0142",
      "(555) 010-0142",
      "+1 555-010-0142",
    ]) {
      expect(PHONE.test(`Call ${planted} any time.`)).toBe(true);
    }
    expect(DIGIT_RUN.test("Call 5550100142 any time.")).toBe(true);
  });

  test("does not take a resume's ordinary numbers for a phone number", () => {
    const ordinary =
      "Saved $8,000/month ($96K/year) for 1,500+ dealers, 4,800+ tests (>90%), 34.7s to 3.2s, 2,893 SKUs, 9,000+ URLs, 2016-09 to 2025-02.";
    expect(PHONE.test(ordinary)).toBe(false);
    expect(DIGIT_RUN.test(ordinary)).toBe(false);
  });

  test("finds every email address in a text, public or not", () => {
    const text = `Write to ${publicEmail} or ada.personal@mail.example today.`;
    expect(text.match(EMAIL)).toEqual([
      publicEmail,
      "ada.personal@mail.example",
    ]);
  });

  test("reads the whole built site: pages, text files, and files with no extension", () => {
    const files = textFiles();
    expect(files).toContain("index.html");
    expect(files).toContain("card.txt");
    expect(files).toContain("_headers");
    expect(files).toContain(".well-known/security.txt");
    expect(files.length).toBeGreaterThanOrEqual(10);
  });
});

test.describe("what the built site must not hold", () => {
  test("the three resume formats are in the built site, so the checks below have something to read", () => {
    for (const file of resumeFiles) {
      expect(existsSync(join(dist, file)), `${file} is built`).toBe(true);
    }
  });

  test("no file holds anything shaped like a phone number", () => {
    const files = textFiles();
    for (const file of resumeFiles) expect(files).toContain(file);
    expect(filesMatching(files, PHONE)).toEqual([]);
  });

  test("the resume formats hold no run of ten or eleven digits either", () => {
    for (const file of resumeFiles) {
      expect(existsSync(join(dist, file)), `${file} is built`).toBe(true);
    }
    expect(filesMatching(resumeFiles, DIGIT_RUN)).toEqual([]);
  });

  test("every email address, in every file, is the public one", () => {
    const files = textFiles();
    for (const file of resumeFiles) expect(files).toContain(file);
    const found = new Map<string, string[]>();
    for (const file of files) {
      for (const address of read(file).match(EMAIL) ?? []) {
        found.set(address, [...(found.get(address) ?? []), file]);
      }
    }
    // The scan has to see the public address in the resume, or it proves
    // nothing about the others.
    expect(found.get(publicEmail) ?? []).toEqual(
      expect.arrayContaining(resumeFiles),
    );
    expect([...found.keys()]).toEqual([publicEmail]);
  });

  test("the resume's location is a region and a country, nothing closer", () => {
    const resume = JSON.parse(read("resume.json")) as {
      basics: { location: Record<string, unknown> };
    };
    expect(Object.keys(resume.basics.location).sort()).toEqual([
      "countryCode",
      "region",
    ]);
    expect(resume.basics.location.region).toBe("Southern California");
    expect(read("resume.json")).not.toMatch(
      /"(phone|city|address|postalCode)"\s*:/,
    );
  });
});
