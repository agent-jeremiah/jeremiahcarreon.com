// The decision records, read from docs/adr once, when the site is built.
// describeRecords in records-info.ts holds the rules.

import { describeRecords } from "./records-info";

// Every Markdown file in the folder, as text. A new record joins the
// page's list without anyone having to remember to add it.
const files = import.meta.glob<string>("../../../docs/adr/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

export const records = describeRecords(
  Object.entries(files).map(([path, text]) => ({ path, text })),
);
