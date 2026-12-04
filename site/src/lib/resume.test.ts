import { describe, expect, test } from "vitest";
import { fixtureText, fixtureWith } from "./fixtures/resume";
import { monthOf, parseResume, rangeOf } from "./resume";

describe("reading the resume data", () => {
  // Read inside each test, so each one fails or passes by itself.
  const read = () => parseResume(fixtureText);

  test("the basics", () => {
    const resume = read();
    expect(resume.name).toBe("Ada Example");
    expect(resume.label).toBe("Example Engineer | Sample Architect");
    expect(resume.email).toBe("ada@example.com");
    expect(resume.url).toBe("https://example.com/");
    expect(resume.location).toBe("Sampletown, CA");
    expect(resume.availability).toBe("Open to Remote");
    expect(resume.summary).toMatch(/^I build example systems/);
  });

  test("the profiles, in the file's order", () => {
    const resume = read();
    expect(resume.profiles.map((profile) => profile.network)).toEqual([
      "LinkedIn",
      "GitHub",
    ]);
    expect(resume.profiles[1]?.url).toBe("https://github.com/ada-example");
  });

  test("the skill groups, with a note where the file has one", () => {
    const resume = read();
    expect(resume.skills).toEqual([
      {
        name: "Languages",
        keywords: ["TypeScript", "SQL", "Bash"],
        note: undefined,
      },
      {
        name: "Databases",
        keywords: ["PostgreSQL", "Redis"],
        note: "Schema design",
      },
    ]);
  });

  test("the jobs, in the file's order", () => {
    const resume = read();
    expect(resume.jobs.map((job) => job.name)).toEqual([
      "Example Studio",
      "Example Co",
    ]);
    expect(resume.jobs[1]).toMatchObject({
      location: "Sampletown, CA",
      position: "Engineer",
      start: "2019-01",
      end: "2024-02",
    });
    expect(resume.jobs[0]?.end).toBeUndefined();
  });

  test("each project sits under the job it names", () => {
    const resume = read();
    expect(resume.jobs[0]?.projects.map((project) => project.name)).toEqual([
      "Example Portal",
      "Sample Audit",
    ]);
    expect(resume.jobs[1]?.projects).toEqual([]);
    expect(resume.jobs[0]?.projects[0]).toEqual({
      name: "Example Portal",
      roles: ["Sole Engineer"],
      summary: "Serves 1,500+ users",
      highlights: ["**Migration:** Moved 2,893 records with zero downtime."],
    });
    expect(resume.jobs[0]?.projects[1]?.roles).toEqual([]);
  });

  test("a location with no city is its region alone", () => {
    const text = fixtureWith((data) => {
      (data.basics.location as { city?: string }).city = undefined;
    });
    expect(parseResume(text).location).toBe("CA");
  });

  test("a location with no region is its city alone", () => {
    const text = fixtureWith((data) => {
      (data.basics.location as { region?: string }).region = undefined;
    });
    expect(parseResume(text).location).toBe("Sampletown");
  });

  test("a resume with no projects and no notes still reads", () => {
    const plain = parseResume(
      fixtureWith((data) => {
        data.projects = [];
        data.basics.custom = { "jeremiahcarreon.com": {} } as never;
      }),
    );
    expect(plain.availability).toBeUndefined();
    expect(plain.jobs[0]?.projects).toEqual([]);
  });
});

describe("a data file the formats can't be built from", () => {
  // Each case must fail for its own reason. The message has to name the
  // place in the file, so a test can't pass just because something threw.
  test.each([
    ["text that is not JSON", "not json", /not JSON/],
    ["a list", "[]", /does not hold a resume/],
    [
      "no basics",
      fixtureWith((data) => {
        (data as { basics?: unknown }).basics = undefined;
      }),
      /basics: it is missing/,
    ],
    [
      "no name",
      fixtureWith((data) => {
        (data.basics as { name?: string }).name = undefined;
      }),
      /basics\.name: it is missing/,
    ],
    [
      "a name that is a number",
      fixtureWith((data) => {
        (data.basics as { name: unknown }).name = 7;
      }),
      /basics\.name: it is not text/,
    ],
    [
      "a location with no city and no region",
      fixtureWith((data) => {
        data.basics.location = { countryCode: "US" } as never;
      }),
      /basics\.location: it needs a city or a region/,
    ],
    [
      "no jobs",
      fixtureWith((data) => {
        data.work = [];
      }),
      /work: it is empty/,
    ],
    [
      "a job with no position",
      fixtureWith((data) => {
        (data.work[0] as { position?: string }).position = undefined;
      }),
      /work\[0\]\.position: it is missing/,
    ],
    [
      "a job with no highlights",
      fixtureWith((data) => {
        data.work[1].highlights = [];
      }),
      /work\[1\]\.highlights: it is empty/,
    ],
    [
      "a date that is not a year and a month",
      fixtureWith((data) => {
        data.work[0].startDate = "March 2024";
      }),
      /work\[0\]\.startDate: a date is a year and a month/,
    ],
    [
      "a project that names no job",
      fixtureWith((data) => {
        data.projects[0].entity = "Nobody Inc";
      }),
      /projects\[0\]\.entity: it names no job/,
    ],
    [
      "a project that names two jobs",
      fixtureWith((data) => {
        data.work[1].name = "Example Studio";
      }),
      /projects\[0\]\.entity: it names more than one job/,
    ],
    [
      "a highlight with broken bold",
      fixtureWith((data) => {
        data.work[0].highlights = ["**Broken: text"];
      }),
      /work\[0\]\.highlights\[0\]: its bold marks are not in matched pairs/,
    ],
  ])("%s stops the build, and says why", (_label, text, why) => {
    expect(() => parseResume(text)).toThrow(why);
  });
});

describe("dates", () => {
  test("a year and a month become a short month and a year", () => {
    expect(monthOf("2025-03")).toBe("Mar 2025");
    expect(monthOf("2014-10")).toBe("Oct 2014");
    expect(monthOf("2016-12")).toBe("Dec 2016");
  });

  test("a job that has ended shows both dates", () => {
    expect(rangeOf({ start: "2016-09", end: "2025-02" })).toBe(
      "Sep 2016 to Feb 2025",
    );
  });

  test("a job with no end date runs to the present", () => {
    expect(rangeOf({ start: "2025-03", end: undefined })).toBe(
      "Mar 2025 to present",
    );
  });
});
