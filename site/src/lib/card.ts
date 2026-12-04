// Builds the plain text card: the home page's label, for a terminal.

const WIDTH = 72;
const INDENT = "  ";

interface CardFacts {
  firstName: string;
  lastName: string;
  location: string;
  roles: readonly string[];
  terms: string;
  email: string;
  linkedin: string;
  summary: string;
  repo: string;
}

/** Breaks text into lines no longer than the width, at spaces only. */
function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line !== "" && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line === "" ? word : `${line} ${word}`;
    }
  }
  if (line !== "") lines.push(line);
  return lines;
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
    zone("CONTACT", [facts.email, facts.linkedin]),
    zone("ORIGIN", [facts.repo]),
  ];
  return [rule, zones.join("\n\n"), rule].join("\n") + "\n";
}
