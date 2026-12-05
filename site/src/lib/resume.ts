// Reads the resume data file for the formats that are drawn from it: the
// page and the plain text. A file they can't be drawn from stops the
// build, with a message that names the place in the file.
//
// The fuller checks on the file, the privacy rules among them, are in
// tools/resume-data.ts. They run with the tests.

import { boldIsMatched } from "./inline";

export interface Project {
  name: string;
  roles: string[];
  summary: string | undefined;
  highlights: string[];
}

export interface Job {
  name: string;
  location: string | undefined;
  position: string;
  start: string;
  end: string | undefined;
  highlights: string[];
  projects: Project[];
}

export interface Resume {
  name: string;
  label: string;
  email: string;
  url: string;
  summary: string;
  /** Where I am, as the resume prints it: "City, CA", or the region alone. */
  location: string;
  availability: string | undefined;
  profiles: { network: string; username: string; url: string }[];
  skills: { name: string; keywords: string[]; note: string | undefined }[];
  jobs: Job[];
}

type Json = Record<string, unknown>;

/** The name this site's own fields are filed under, inside "custom". */
const CUSTOM = "jeremiahcarreon.com";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

// prettier-ignore
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function fail(path: string, problem: string): never {
  throw new Error(`${path}: ${problem}`);
}

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const at = (path: string, key: string) =>
  path === "" ? key : `${path}.${key}`;

/** A group of fields that must be there. */
function groupAt(owner: Json, path: string, key: string): Json {
  const value = owner[key];
  if (value === undefined) fail(at(path, key), "it is missing.");
  if (!isRecord(value)) fail(at(path, key), "it is not a group of fields.");
  return value;
}

/** A text that may be left out. */
function optionalTextAt(
  owner: Json,
  path: string,
  key: string,
): string | undefined {
  const value = owner[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") fail(at(path, key), "it is not text.");
  return value;
}

/** A text that must be there. */
function textAt(owner: Json, path: string, key: string): string {
  return (
    optionalTextAt(owner, path, key) ?? fail(at(path, key), "it is missing.")
  );
}

/** A list that may be left out. Left out reads as empty. */
function optionalListAt(owner: Json, path: string, key: string): unknown[] {
  const value = owner[key];
  if (value === undefined) return [];
  if (!Array.isArray(value)) fail(at(path, key), "it is not a list.");
  return value as unknown[];
}

/** A list that must be there and must hold something. */
function listAt(owner: Json, path: string, key: string): unknown[] {
  if (owner[key] === undefined) fail(at(path, key), "it is missing.");
  const list = optionalListAt(owner, path, key);
  if (list.length === 0) fail(at(path, key), "it is empty.");
  return list;
}

/** Every item of a list as text. */
function textsOf(list: unknown[], path: string): string[] {
  return list.map((item, index) =>
    typeof item === "string"
      ? item
      : fail(`${path}[${String(index)}]`, "it is not text."),
  );
}

/** Every item of a list as a group of fields, with its place in the file. */
function groupsOf(list: unknown[], path: string): [Json, string][] {
  return list.map((item, index): [Json, string] => {
    const here = `${path}[${String(index)}]`;
    return isRecord(item)
      ? [item, here]
      : fail(here, "it is not a group of fields.");
  });
}

/** This site's own fields on a part of the file. None is the usual case. */
function customOf(owner: Json): Json {
  const custom = isRecord(owner.custom) ? owner.custom[CUSTOM] : undefined;
  return isRecord(custom) ? custom : {};
}

/** A date that may be left out. */
function optionalDateAt(
  owner: Json,
  path: string,
  key: string,
): string | undefined {
  const value = owner[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !MONTH.test(value)) {
    fail(at(path, key), "a date is a year and a month, like 2024-03.");
  }
  return value;
}

/** The sentences under a job or a project. Their bold marks must pair up. */
function highlightsAt(owner: Json, path: string): string[] {
  const here = at(path, "highlights");
  const highlights = textsOf(listAt(owner, path, "highlights"), here);
  highlights.forEach((highlight, index) => {
    if (!boldIsMatched(highlight)) {
      fail(
        `${here}[${String(index)}]`,
        "its bold marks are not in matched pairs.",
      );
    }
  });
  return highlights;
}

/** "City, CA", or whichever of the two the file holds. */
function locationOf(basics: Json): string {
  const location = groupAt(basics, "basics", "location");
  const parts = [
    optionalTextAt(location, "basics.location", "city"),
    optionalTextAt(location, "basics.location", "region"),
  ].filter((part) => part !== undefined);
  if (parts.length === 0) {
    fail("basics.location", "it needs a city or a region.");
  }
  return parts.join(", ");
}

function jobOf(job: Json, path: string): Job {
  return {
    name: textAt(job, path, "name"),
    location: optionalTextAt(job, path, "location"),
    position: textAt(job, path, "position"),
    start:
      optionalDateAt(job, path, "startDate") ??
      fail(at(path, "startDate"), "it is missing."),
    end: optionalDateAt(job, path, "endDate"),
    highlights: highlightsAt(job, path),
    projects: [],
  };
}

/** Reads the resume data file. Throws if the formats can't be drawn from it. */
export function parseResume(text: string): Resume {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("The resume data file is not JSON.");
  }
  if (!isRecord(data)) {
    throw new Error("The resume data file does not hold a resume.");
  }

  // Read in the file's own order, so the first problem reported is the
  // first one in the file.
  const basics = groupAt(data, "", "basics");
  const resume: Resume = {
    name: textAt(basics, "basics", "name"),
    label: textAt(basics, "basics", "label"),
    email: textAt(basics, "basics", "email"),
    url: textAt(basics, "basics", "url"),
    summary: textAt(basics, "basics", "summary"),
    location: locationOf(basics),
    availability: optionalTextAt(
      customOf(basics),
      "basics.custom",
      "availability",
    ),
    profiles: groupsOf(
      optionalListAt(basics, "basics", "profiles"),
      "basics.profiles",
    ).map(([profile, path]) => ({
      network: textAt(profile, path, "network"),
      username: textAt(profile, path, "username"),
      url: textAt(profile, path, "url"),
    })),
    skills: groupsOf(listAt(data, "", "skills"), "skills").map(
      ([skill, path]) => ({
        name: textAt(skill, path, "name"),
        keywords: textsOf(
          listAt(skill, path, "keywords"),
          at(path, "keywords"),
        ),
        note: optionalTextAt(customOf(skill), at(path, "custom"), "note"),
      }),
    ),
    jobs: groupsOf(listAt(data, "", "work"), "work").map(([job, path]) =>
      jobOf(job, path),
    ),
  };

  // Each project sits under the one job it names.
  for (const [project, path] of groupsOf(
    optionalListAt(data, "", "projects"),
    "projects",
  )) {
    const entity = textAt(project, path, "entity");
    const owners = resume.jobs.filter((job) => job.name === entity);
    const owner = owners.at(0);
    if (owner === undefined) {
      fail(at(path, "entity"), "it names no job in this resume.");
    }
    if (owners.length > 1) {
      fail(at(path, "entity"), "it names more than one job in this resume.");
    }
    owner.projects.push({
      name: textAt(project, path, "name"),
      roles: textsOf(optionalListAt(project, path, "roles"), at(path, "roles")),
      summary: optionalTextAt(project, path, "summary"),
      highlights: highlightsAt(project, path),
    });
  }

  return resume;
}

/** "2025-03" as "Mar 2025". */
export function monthOf(date: string): string {
  const [year = "", month = ""] = date.split("-");
  return `${MONTHS[Number(month) - 1] ?? ""} ${year}`;
}

/** A job's dates, as "Mar 2025 to present". */
export function rangeOf(job: {
  start: string;
  end: string | undefined;
}): string {
  return `${monthOf(job.start)} to ${job.end ? monthOf(job.end) : "present"}`;
}
