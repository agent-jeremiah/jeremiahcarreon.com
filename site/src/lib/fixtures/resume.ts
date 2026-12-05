// An invented resume for the unit tests. Nothing in it is real.

export const fixture = {
  $schema: "https://example.com/schema.json",
  basics: {
    name: "Ada Example",
    label: "Example Engineer | Sample Architect",
    email: "ada@example.com",
    url: "https://example.com/",
    summary:
      "I build example systems—carefully. I have done so for twelve years, across several sample industries, and I mean to keep going for many more.",
    location: { city: "Sampletown", region: "CA", countryCode: "US" },
    profiles: [
      {
        network: "LinkedIn",
        username: "ada-example",
        url: "https://www.linkedin.com/in/ada-example",
      },
      {
        network: "GitHub",
        username: "ada-example",
        url: "https://github.com/ada-example",
      },
    ],
    custom: { "jeremiahcarreon.com": { availability: "Open to Remote" } },
  },
  skills: [
    { name: "Languages", keywords: ["TypeScript", "SQL", "Bash"] },
    {
      name: "Databases",
      keywords: ["PostgreSQL", "Redis"],
      custom: { "jeremiahcarreon.com": { note: "Schema design" } },
    },
  ],
  work: [
    {
      name: "Example Studio",
      location: "Example Region",
      position: "Principal Engineer (Independent)",
      startDate: "2024-03",
      highlights: [
        "**Ownership:** Shipped the example product with full on-call ownership across three sample teams.",
      ],
    },
    {
      name: "Example Co",
      location: "Sampletown, CA",
      position: "Engineer",
      startDate: "2019-01",
      endDate: "2024-02",
      highlights: [
        "**Billing:** Saved $1,000/month.",
        "Mentored two junior engineers.",
      ],
    },
  ],
  projects: [
    {
      name: "Example Portal",
      entity: "Example Studio",
      roles: ["Sole Engineer"],
      summary: "Serves 1,500+ users",
      highlights: ["**Migration:** Moved 2,893 records with zero downtime."],
    },
    {
      name: "Sample Audit",
      entity: "Example Studio",
      summary: "Security Review",
      highlights: ["**Review:** Found 4 issues."],
    },
  ],
};

export const fixtureText = JSON.stringify(fixture);

/** The fixture with one change, as the text of a data file. */
export function fixtureWith(change: (data: typeof fixture) => void): string {
  const copy = structuredClone(fixture);
  change(copy);
  return JSON.stringify(copy);
}
