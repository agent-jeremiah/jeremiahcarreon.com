// Compares the rules live on GitHub with the rules file in this repo.
// check-rules.ts fetches the live rules. This file only compares.

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A value as JSON with its keys in order, so two values compare as text. */
function inOrder(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(inOrder);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, inOrder(value[key])]),
  );
}

function show(value: unknown): string {
  return value === undefined ? "nothing" : JSON.stringify(inOrder(value));
}

/** The rules of a ruleset, by type. */
function byType(ruleset: Json): Map<string, Json> {
  const rules = Array.isArray(ruleset.rules) ? ruleset.rules : [];
  return new Map(
    rules
      .filter(isRecord)
      .map((rule) => [
        String(rule.type),
        isRecord(rule.parameters) ? rule.parameters : {},
      ]),
  );
}

// The fields that say what the rules are and where they apply. GitHub adds
// others by itself, such as an ID and dates, and those are not compared.
// The public API hides the bypass list, so it can't be compared here.
const TOP_FIELDS = ["name", "target", "enforcement", "conditions"];

/** Lists how the live rules differ from the rules file. Empty means they match. */
export function compareRules(file: unknown, live: unknown): string[] {
  if (!isRecord(file)) return ["The rules file is not a ruleset."];
  if (!isRecord(live) || !Array.isArray(live.rules)) {
    return ["GitHub's answer is not a ruleset."];
  }

  const differences: string[] = [];

  for (const field of TOP_FIELDS) {
    if (show(live[field]) !== show(file[field])) {
      differences.push(
        `The rules differ at ${field}. Live: ${show(live[field])}. File: ${show(file[field])}.`,
      );
    }
  }

  const wanted = byType(file);
  const found = byType(live);
  for (const type of wanted.keys()) {
    if (!found.has(type)) {
      differences.push(
        `The live rules have no ${type} rule. The file has one.`,
      );
    }
  }
  for (const [type, liveSettings] of found) {
    const fileSettings = wanted.get(type);
    if (fileSettings === undefined) {
      differences.push(
        `The live rules have a ${type} rule. The file has none.`,
      );
      continue;
    }
    const settings = new Set([
      ...Object.keys(fileSettings),
      ...Object.keys(liveSettings),
    ]);
    for (const setting of [...settings].sort()) {
      if (show(liveSettings[setting]) !== show(fileSettings[setting])) {
        differences.push(
          `The ${type} rule differs at ${setting}. Live: ${show(liveSettings[setting])}. File: ${show(fileSettings[setting])}.`,
        );
      }
    }
  }

  return differences;
}
