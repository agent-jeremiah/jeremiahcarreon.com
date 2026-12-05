// Checks the resume data file. Every resume format is built from that one
// file, so a mistake in it would show up in all of them.
//
// The privacy rules come first. They use general patterns only. No private
// value is written here, in a test, or in a report.

export interface ResumeRules {
  /** The one email address the resume may hold. */
  publicEmail: string;
  /** The characters the site's font holds, as Unicode ranges. */
  fontCharacters: string;
}

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// The four patterns below are the shapes the scan of the built site looks
// for, in site/tests/privacy.spec.ts. That file keeps its own copy on
// purpose, so a change here can't weaken the scan there.

// Ten digits grouped 3-3-4, with at least one space, dot, or dash between
// the groups, or brackets around the first group.
const PHONE =
  /(?<!\d)(?:\(\d{3}\)\s?|\d{3}[\s.-])\d{3}[\s.-]?\d{4}(?!\d)|(?<!\d)\d{6}[\s.-]\d{4}(?!\d)/;

// Ten or eleven digits with nothing between them but spaces, dots, dashes,
// or brackets, wherever those fall.
const TEN_DIGITS = /(?<!\d)(?:\d[\s.()-]{0,3}){9,10}\d(?!\d)/;

// A number, one to three capitalized words, and a street word.
const STREET =
  /\b\d{1,6} (?:[A-Z][A-Za-z]+ ){1,3}(?:Street|St|Road|Rd|Avenue|Ave|Boulevard|Blvd|Drive|Dr|Lane|Ln|Way|Court|Ct|Place|Pl|Highway|Hwy)\b/;

// A US ZIP code after a state's two letters, or one with its four extra
// digits. Five digits alone are too common to refuse.
const POSTAL = /\b[A-Z]{2} \d{5}(?:-\d{4})?\b|(?<!\d)\d{5}-\d{4}(?!\d)/;

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

// Field names a resume here never has, whatever they hold. A city is
// allowed, so "city" is not on this list.
const STREET_FIELDS = new Set(["address", "postalCode"]);

/** Reads the list of characters from the script that builds the font. */
export function fontCharactersFrom(script: string): string {
  const found = /^characters='([^']+)'$/m.exec(script);
  if (!found?.[1]) {
    throw new Error("The font script does not list its characters.");
  }
  return found[1];
}

/** Turns "U+0020-007E,U+00A0" into pairs of first and last code points. */
function rangesOf(characters: string): [number, number][] {
  return characters.split(",").map((part) => {
    const [first, last = first] = part.replace("U+", "").split("-");
    return [parseInt(first ?? "", 16), parseInt(last ?? "", 16)];
  });
}

/** Checks one piece of text. Returns what is wrong, without repeating it. */
function checkText(text: string, rules: ResumeRules): string[] {
  if (text === "") return ["it is empty."];
  const problems: string[] = [];

  if (text !== text.trim() || /\s\s|[^\S ]/.test(text)) {
    problems.push("it has stray spacing.");
  }
  if (PHONE.test(text) || TEN_DIGITS.test(text)) {
    problems.push("it holds what looks like a phone number.");
  }
  if ((text.match(EMAIL) ?? []).some((found) => found !== rules.publicEmail)) {
    problems.push("it holds an email address that is not the public one.");
  }
  if (STREET.test(text)) {
    problems.push("it holds what looks like a street address.");
  }
  if (POSTAL.test(text)) {
    problems.push("it holds what looks like a postal code.");
  }

  // Take out every matched pair of double stars. Any mark left over is
  // markup the formats don't know how to draw.
  const withoutBold = text.replace(/\*\*[^*]+\*\*/g, "");
  if (/[*`]|\]\(/.test(withoutBold)) {
    problems.push("the only markup allowed is **bold**, in matched pairs.");
  }

  const ranges = rangesOf(rules.fontCharacters);
  for (const character of text) {
    // Spacing has its own rule above.
    if (/\s/.test(character)) continue;
    const code = character.codePointAt(0) ?? 0;
    if (!ranges.some(([first, last]) => code >= first && code <= last)) {
      const hex = code.toString(16).toUpperCase().padStart(4, "0");
      problems.push(
        `it uses a character the site's font does not hold, U+${hex}.`,
      );
      break;
    }
  }

  return problems;
}

/** Walks every value in the file and checks each text and each field name. */
function checkEverywhere(
  value: unknown,
  path: string,
  rules: ResumeRules,
  problems: string[],
): void {
  if (typeof value === "string") {
    for (const problem of checkText(value, rules)) {
      problems.push(`${path}: ${problem}`);
    }
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => {
      checkEverywhere(item, `${path}[${String(index)}]`, rules, problems);
    });
  } else if (isRecord(value)) {
    for (const [key, inner] of Object.entries(value)) {
      const here = path === "" ? key : `${path}.${key}`;
      if (key === "phone") {
        problems.push(`${here}: a resume here holds no phone number.`);
      }
      if (STREET_FIELDS.has(key)) {
        problems.push(
          `${here}: a resume here holds no street address and no postal code.`,
        );
      }
      checkEverywhere(inner, here, rules, problems);
    }
  }
}

/** Says a field is missing, or that a list is empty. */
function need(
  owner: Json,
  key: string,
  path: string,
  problems: string[],
): void {
  const value = owner[key];
  if (value === undefined) {
    problems.push(`${path}.${key}: it is missing.`);
  } else if (Array.isArray(value) && value.length === 0) {
    problems.push(`${path}.${key}: it is empty.`);
  }
}

function checkJobs(work: unknown[], problems: string[]): void {
  let earlierStart: string | undefined;
  work.forEach((job, index) => {
    const path = `work[${String(index)}]`;
    if (!isRecord(job)) return;
    for (const key of ["name", "position", "startDate", "highlights"]) {
      need(job, key, path, problems);
    }

    const dates: Record<string, string | undefined> = {};
    for (const key of ["startDate", "endDate"]) {
      const date = job[key];
      if (date === undefined) continue;
      if (typeof date === "string" && MONTH.test(date)) {
        dates[key] = date;
      } else {
        problems.push(
          `${path}.${key}: a date is a year and a month, like 2024-03.`,
        );
      }
    }
    const { startDate, endDate } = dates;

    if (job.endDate === undefined && index > 0) {
      problems.push(
        `${path}.endDate: only the first job may be without an end date.`,
      );
    }
    // A year and a month, written this way, sort as plain text.
    if (startDate && endDate && endDate < startDate) {
      problems.push(`${path}.endDate: the job ends before it starts.`);
    }
    if (startDate && earlierStart && startDate > earlierStart) {
      problems.push(`${path}.startDate: the jobs are not newest first.`);
    }
    earlierStart = startDate ?? earlierStart;
  });
}

/** Lists what is wrong with a resume data file. Empty means nothing. */
export function checkResumeData(data: unknown, rules: ResumeRules): string[] {
  if (!isRecord(data)) return ["The file does not hold a resume."];

  const problems: string[] = [];
  checkEverywhere(data, "", rules, problems);

  const basics = isRecord(data.basics) ? data.basics : {};
  for (const key of ["name", "label", "email", "url", "summary"]) {
    need(basics, key, "basics", problems);
  }

  const work = Array.isArray(data.work) ? data.work : [];
  if (work.length === 0) problems.push("work: it is empty.");
  checkJobs(work, problems);

  const skills = Array.isArray(data.skills) ? data.skills : [];
  skills.forEach((skill, index) => {
    if (!isRecord(skill)) return;
    const path = `skills[${String(index)}]`;
    need(skill, "name", path, problems);
    need(skill, "keywords", path, problems);
  });

  const jobNames = work.filter(isRecord).map((job) => job.name);
  const projects = Array.isArray(data.projects) ? data.projects : [];
  projects.forEach((project, index) => {
    if (!isRecord(project)) return;
    const path = `projects[${String(index)}]`;
    need(project, "name", path, problems);
    need(project, "highlights", path, problems);
    const matches = jobNames.filter((name) => name === project.entity).length;
    if (matches === 0) {
      problems.push(`${path}.entity: it names no job in this resume.`);
    } else if (matches > 1) {
      problems.push(
        `${path}.entity: it names more than one job in this resume.`,
      );
    }
  });

  return problems;
}
