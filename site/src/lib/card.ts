// Builds the plain text card: the home page's label, for a terminal.

import { wrap } from "./wrap";

const WIDTH = 72;
const INDENT = "  ";

interface CardFacts {
  firstName: string;
  lastName: string;
  location: string;
  roles: readonly string[];
  terms: string;
  /** The resume's addresses, in the formats a terminal can show. */
  documents: readonly string[];
  email: string;
  linkedin: string;
  summary: string;
  repo: string;
}

function zone(label: string, lines: string[]): string {
  const body = lines.flatMap((line) => wrap(line, WIDTH - INDENT.length));
  return [label, ...body.map((line) => INDENT + line)].join("\n");
}

export function renderCard(facts: CardFacts): string {
  const rule = "=".repeat(WIDTH);
  const zones = [
    zone("FROM", [`${facts.firstName} ${facts.lastName}`, facts.location]),
    zone("ROLES", [...facts.roles, facts.terms]),
    zone("SUMMARY", [facts.summary]),
    zone("DOCUMENTS AND CONTACT", [
      ...facts.documents,
      facts.email,
      facts.linkedin,
    ]),
    zone("ORIGIN", [facts.repo]),
  ];
  return [rule, zones.join("\n\n"), rule].join("\n") + "\n";
}
