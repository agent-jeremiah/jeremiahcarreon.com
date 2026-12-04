import { describe, expect, test } from "vitest";
import { fixture, fixtureText } from "./fixtures/resume";
import { parseResume } from "./resume";
import { renderResumeText } from "./resume-text";

// Rendered inside each test, so each one fails or passes by itself.
const text = () => renderResumeText(parseResume(fixtureText));
const lines = () => text().split("\n");
const oneLine = () => text().replace(/\s+/g, " ");

describe("the resume as plain text", () => {
  test("opens with the name, the headline, and how to reach me", () => {
    expect(lines().slice(0, 10)).toEqual([
      "=".repeat(72),
      "Ada Example",
      "Example Engineer | Sample Architect",
      "",
      "Example Region (Open to Remote)",
      "ada@example.com",
      "https://example.com/",
      "https://www.linkedin.com/in/ada-example",
      "https://github.com/ada-example",
      "=".repeat(72),
    ]);
  });

  test("has the three sections of the resume, in order, in capitals", () => {
    const titles = lines().filter((line) => /^[A-Z][A-Z ]+$/.test(line));
    expect(titles).toEqual([
      "SUMMARY",
      "CORE TECHNICAL STACK",
      "PROFESSIONAL EXPERIENCE",
    ]);
  });

  test("carries the summary word for word", () => {
    expect(oneLine()).toContain(fixture.basics.summary);
  });

  test("lists each skill group, with its note in brackets", () => {
    expect(text()).toContain("Languages\n  TypeScript, SQL, Bash\n");
    expect(text()).toContain(
      "Databases\n  PostgreSQL, Redis (Schema design)\n",
    );
  });

  test("gives each job its company, place, position, and dates", () => {
    expect(text()).toContain(
      "Example Studio | Example Region\nPrincipal Engineer (Independent)\nMar 2024 to present\n",
    );
    expect(text()).toContain(
      "Example Co | Sampletown, CA\nEngineer\nJan 2019 to Feb 2024\n",
    );
  });

  test("carries every highlight word for word, without the stars", () => {
    const all = [...fixture.work, ...fixture.projects].flatMap(
      (entry) => entry.highlights,
    );
    expect(all).toHaveLength(5);
    for (const highlight of all) {
      expect(oneLine()).toContain(highlight.replaceAll("**", ""));
    }
    expect(text()).not.toContain("*");
  });

  test("starts each highlight with a dash and lines up the lines under it", () => {
    expect(text()).toContain(
      "- Ownership: Shipped the example product with full on-call ownership\n  across three sample teams.\n",
    );
  });

  test("puts each project under its job, indented, with its role and note", () => {
    expect(text()).toContain(
      "  Example Portal\n  Sole Engineer | Serves 1,500+ users\n\n  - Migration: Moved 2,893 records with zero downtime.\n",
    );
    expect(text()).toContain("  Sample Audit\n  Security Review\n");
    const portal = text().indexOf("Example Portal");
    expect(portal).toBeGreaterThan(text().indexOf("Example Studio |"));
    expect(portal).toBeLessThan(text().indexOf("Example Co |"));
  });

  test("fits a terminal: no line is longer than 72 characters", () => {
    const longest = Math.max(...lines().map((line) => Array.from(line).length));
    expect(longest).toBeGreaterThan(0);
    expect(longest).toBeLessThanOrEqual(72);
  });

  test("has no spaces at the end of a line, no tabs, and one line break at the end", () => {
    expect(text()).not.toMatch(/ \n/);
    expect(text()).not.toContain("\t");
    expect(text().endsWith("\n")).toBe(true);
    expect(text().endsWith("\n\n")).toBe(false);
  });

  test("never has more than one empty line in a row", () => {
    expect(text()).toContain("\n\n");
    expect(text()).not.toContain("\n\n\n");
  });
});
