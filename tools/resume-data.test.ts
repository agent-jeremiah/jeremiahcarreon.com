import { readFileSync } from "node:fs";
import { join } from "node:path";
import jsonResume from "@jsonresume/schema";
import { describe, expect, test } from "vitest";
import { checkResumeData, fontCharactersFrom } from "./resume-data.ts";

type Json = Record<string, unknown>;

const rules = {
  publicEmail: "ada@example.com",
  region: "Example Region",
  fontCharacters: "U+0020-007E,U+00A0,U+2014",
};

// The shape of the invented resume below. It is loose on purpose, so a
// test can add a field that should not be there.
interface Entry extends Json {
  highlights: string[];
}
interface Fixture extends Json {
  basics: Json & { location: Json };
  skills: Json[];
  work: [Entry, Entry];
  projects: [Entry];
}

/** A small resume that follows every rule. All of it is invented. */
function resume(change: (data: Fixture) => void = () => undefined): Fixture {
  const data: Fixture = {
    $schema: jsonResume.schema.$id,
    basics: {
      name: "Ada Example",
      label: "Example Engineer",
      email: "ada@example.com",
      url: "https://example.com/",
      summary: "I build example systems—carefully.",
      location: { region: "Example Region", countryCode: "US" },
      profiles: [
        {
          network: "GitHub",
          username: "ada-example",
          url: "https://github.com/ada-example",
        },
      ],
    },
    skills: [{ name: "Languages", keywords: ["TypeScript", "SQL"] }],
    work: [
      {
        name: "Example Studio",
        location: "Example Region",
        position: "Principal Engineer",
        startDate: "2024-03",
        highlights: ["**Ownership:** Shipped the example product."],
      },
      {
        name: "Example Co",
        location: "Sampletown, CA",
        position: "Engineer",
        startDate: "2019-01",
        endDate: "2024-02",
        highlights: ["**Billing:** Saved $1,000/month and 12+ hrs/week."],
      },
    ],
    projects: [
      {
        name: "Example Portal",
        entity: "Example Studio",
        roles: ["Sole Engineer"],
        summary: "Serves 1,500+ users",
        highlights: ["**Migration:** Moved 2,893 records in 34.7s."],
      },
    ],
  };
  change(data);
  return data;
}

const check = (data: unknown) => checkResumeData(data, rules);

describe("a resume that follows the rules", () => {
  test("has no problems", () => {
    expect(check(resume())).toEqual([]);
  });

  test("the numbers a resume normally holds are not taken for a phone number", () => {
    const data = resume((d) => {
      d.work[0].highlights = [
        "Saved $8,000/month ($96K/year) across 1,500+ dealers and 4,800+ tests (>90% coverage).",
        "Cut load time from 34.7s to 3.2s for 9,000+ pages and 2,893 items in 2025.",
      ];
    });
    expect(check(data)).toEqual([]);
  });
});

describe("contact details that must stay private", () => {
  test("a phone field is refused", () => {
    const data = resume((d) => {
      d.basics.phone = "555-010-0142";
    });
    expect(check(data)).toContain(
      "basics.phone: a resume here holds no phone number.",
    );
  });

  test.each([
    ["with dashes", "Call 555-010-0142 any time."],
    ["with dots", "Call 555.010.0142 any time."],
    ["with spaces", "Call 555 010 0142 any time."],
    ["with an area code in brackets", "Call (555) 010-0142 any time."],
    ["as ten digits in a row", "Call 5550100142 any time."],
    ["with a country code", "Call +1 555-010-0142 any time."],
  ])("a phone number %s, inside any text, is refused", (_label, text) => {
    const data = resume((d) => {
      d.basics.summary = text;
    });
    expect(check(data)).toEqual([
      "basics.summary: it holds what looks like a phone number.",
    ]);
  });

  test("any email address other than the public one is refused", () => {
    const data = resume((d) => {
      d.basics.email = "ada.personal@mail.example";
    });
    expect(check(data)).toEqual([
      "basics.email: it holds an email address that is not the public one.",
    ]);
  });

  test("a second address hidden inside a sentence is refused", () => {
    const data = resume((d) => {
      d.work[1].highlights[0] = "Write to ada.personal@mail.example for more.";
    });
    expect(check(data)).toEqual([
      "work[1].highlights[0]: it holds an email address that is not the public one.",
    ]);
  });

  test("the public address may appear", () => {
    const data = resume((d) => {
      d.basics.summary = "Write to ada@example.com for more.";
    });
    expect(check(data)).toEqual([]);
  });

  test.each(["city", "address", "postalCode"])(
    "a %s in the location is refused",
    (key) => {
      const data = resume((d) => {
        d.basics.location[key] = "Sampletown";
      });
      expect(check(data)).toEqual([
        `basics.location.${key}: the location holds a region and a country, nothing closer.`,
      ]);
    },
  );

  test("a region other than the agreed one is refused", () => {
    const data = resume((d) => {
      d.basics.location.region = "Sampletown, CA";
    });
    expect(check(data)).toEqual([
      'basics.location.region: it must read "Example Region".',
    ]);
  });

  test("a street address tucked into a work entry is refused", () => {
    const data = resume((d) => {
      d.work[1].location = { city: "Sampletown", address: "1 Example Road" };
    });
    const problems = check(data);
    expect(problems).toContain(
      "work[1].location.city: the location holds a region and a country, nothing closer.",
    );
    expect(problems).toContain(
      "work[1].location.address: the location holds a region and a country, nothing closer.",
    );
  });

  test("a report never repeats the private value", () => {
    const data = resume((d) => {
      d.basics.phone = "555-010-0142";
      d.basics.email = "ada.personal@mail.example";
      d.basics.summary =
        "Call 555-010-0142 or write ada.personal@mail.example.";
    });
    const problems = check(data);
    // It has to find them first. A silent report would also "not repeat" them.
    expect(problems).toContain(
      "basics.phone: a resume here holds no phone number.",
    );
    expect(problems).toContain(
      "basics.email: it holds an email address that is not the public one.",
    );
    expect(problems).toContain(
      "basics.summary: it holds what looks like a phone number.",
    );
    const report = problems.join("\n");
    expect(report).not.toContain("0142");
    expect(report).not.toContain("mail.example");
  });
});

describe("the parts every format is built from", () => {
  test.each(["name", "label", "email", "url", "summary"])(
    "basics.%s must be there",
    (key) => {
      const data = resume((d) => {
        d.basics[key] = undefined;
      });
      expect(check(data)).toContain(`basics.${key}: it is missing.`);
    },
  );

  test.each(["name", "position", "startDate", "highlights"])(
    "each job needs its %s",
    (key) => {
      const data = resume((d) => {
        d.work[1][key] = undefined;
      });
      expect(check(data)).toContain(`work[1].${key}: it is missing.`);
    },
  );

  test("a job with no highlights is refused", () => {
    const data = resume((d) => {
      d.work[1].highlights = [];
    });
    expect(check(data)).toContain("work[1].highlights: it is empty.");
  });

  test("a resume with no jobs is refused", () => {
    const data = resume((d) => {
      d.work.splice(0);
    });
    expect(check(data)).toContain("work: it is empty.");
  });

  test("each skill group needs a name and at least one keyword", () => {
    const data = resume((d) => {
      d.skills = [{ name: "Languages", keywords: [] }, { keywords: ["SQL"] }];
    });
    const problems = check(data);
    expect(problems).toContain("skills[0].keywords: it is empty.");
    expect(problems).toContain("skills[1].name: it is missing.");
  });

  test("a project must belong to exactly one job, by name", () => {
    const orphan = resume((d) => {
      d.projects[0].entity = "Nobody Inc";
    });
    expect(check(orphan)).toEqual([
      "projects[0].entity: it names no job in this resume.",
    ]);
    const unclear = resume((d) => {
      d.work[1].name = "Example Studio";
    });
    expect(check(unclear)).toEqual([
      "projects[0].entity: it names more than one job in this resume.",
    ]);
  });

  test("something that is not a resume at all is refused", () => {
    expect(check(null)).toEqual(["The file does not hold a resume."]);
    expect(check([])).toEqual(["The file does not hold a resume."]);
    expect(check("resume")).toEqual(["The file does not hold a resume."]);
  });
});

describe("dates", () => {
  test.each([
    ["a month name", "March 2024"],
    ["a thirteenth month", "2024-13"],
    ["a full date", "2024-03-01"],
    ["a year alone", "2024"],
  ])(
    "%s is refused, because every date here is a year and a month",
    (_label, date) => {
      const data = resume((d) => {
        d.work[0].startDate = date;
      });
      expect(check(data)).toContain(
        "work[0].startDate: a date is a year and a month, like 2024-03.",
      );
    },
  );

  test("a job that ends before it starts is refused", () => {
    const data = resume((d) => {
      d.work[1].endDate = "2018-12";
    });
    expect(check(data)).toEqual([
      "work[1].endDate: the job ends before it starts.",
    ]);
  });

  test("only the first job may have no end date", () => {
    const data = resume((d) => {
      d.work[1].endDate = undefined;
    });
    expect(check(data)).toEqual([
      "work[1].endDate: only the first job may be without an end date.",
    ]);
  });

  test("jobs must be listed newest first", () => {
    const data = resume((d) => {
      d.work.reverse();
    });
    expect(check(data)).toContain(
      "work[1].startDate: the jobs are not newest first.",
    );
  });
});

describe("text hygiene", () => {
  test.each([
    ["a space at the start", " Shipped it."],
    ["a space at the end", "Shipped it. "],
    ["two spaces in a row", "Shipped  it."],
    ["a line break", "Shipped\nit."],
    ["a tab", "Shipped\tit."],
  ])("%s is refused", (_label, text) => {
    const data = resume((d) => {
      d.work[0].highlights[0] = text;
    });
    expect(check(data)).toEqual([
      "work[0].highlights[0]: it has stray spacing.",
    ]);
  });

  test("an empty text is refused", () => {
    const data = resume((d) => {
      d.work[0].highlights[0] = "";
    });
    expect(check(data)).toEqual(["work[0].highlights[0]: it is empty."]);
  });
});

describe("bold text, the one kind of markup allowed", () => {
  test("a pair of double stars is fine", () => {
    const data = resume((d) => {
      d.work[0].highlights[0] = "**Lead-in:** then the **rest**.";
    });
    expect(check(data)).toEqual([]);
  });

  test.each([
    ["a pair that never closes", "**Lead-in: then the rest."],
    ["a single star", "*Lead-in:* then the rest."],
    ["three pairs of stars and a loose one", "**a** **b** **c"],
    ["empty bold", "**** then the rest."],
    ["code marks", "Use `git log` here."],
    ["a link", "See [the docs](https://example.com)."],
  ])("%s is refused", (_label, text) => {
    const data = resume((d) => {
      d.work[0].highlights[0] = text;
    });
    expect(check(data)).toEqual([
      "work[0].highlights[0]: the only markup allowed is **bold**, in matched pairs.",
    ]);
  });
});

describe("characters the site's font holds", () => {
  test("a character outside the font is refused, by its code", () => {
    const data = resume((d) => {
      d.basics.summary = "I build café systems.";
    });
    expect(check(data)).toEqual([
      "basics.summary: it uses a character the site's font does not hold, U+00E9.",
    ]);
  });

  test("a character the font was given is fine", () => {
    const data = resume((d) => {
      d.basics.summary = "Before—after.";
    });
    expect(check(data)).toEqual([]);
  });

  test("the list of characters is read from the script that builds the font", () => {
    const script = [
      "#!/usr/bin/env bash",
      "# Basic Latin, and more.",
      "characters='U+0020-007E,U+00A0,U+2014'",
      'pyftsubset --unicodes="$characters"',
    ].join("\n");
    expect(fontCharactersFrom(script)).toBe("U+0020-007E,U+00A0,U+2014");
  });

  test("a script with no such list is refused", () => {
    expect(() => fontCharactersFrom("echo hello")).toThrow(
      /does not list its characters/,
    );
  });
});

describe("the resume file in this repo", () => {
  const root = join(import.meta.dirname, "..");
  const read = () => {
    const text = readFileSync(join(root, "data", "resume.json"), "utf8");
    return { text, data: JSON.parse(text) as Json };
  };

  test("follows every rule above", () => {
    const { data } = read();
    const script = readFileSync(join(root, "tools", "subset-fonts.sh"), "utf8");
    const problems = checkResumeData(data, {
      publicEmail: "me@jeremiahcarreon.com",
      region: "Southern California",
      fontCharacters: fontCharactersFrom(script),
    });
    expect(problems).toEqual([]);
  });

  test("is valid by the official JSON Resume schema", async () => {
    const { data } = read();
    const errors = await new Promise((resolve) => {
      jsonResume.validate(data, (found) => {
        resolve(found);
      });
    });
    expect(errors).toBeNull();
  });

  test("names the schema it was checked against", () => {
    const { data } = read();
    expect(data.$schema).toBe(jsonResume.schema.$id);
  });
});

describe("the official checker itself", () => {
  test("refuses a resume with a broken date, so its yes means something", async () => {
    const broken = resume((d) => {
      d.work[0].startDate = "March 2024";
    });
    const errors = await new Promise((resolve) => {
      jsonResume.validate(broken, (found) => {
        resolve(found);
      });
    });
    expect(errors).not.toBeNull();
  });
});
