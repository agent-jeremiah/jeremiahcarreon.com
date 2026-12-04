// Draws the resume as plain text, for a terminal or for a program that
// reads resumes. It is 72 characters wide, like the text card.

import { plainText } from "./inline";
import { rangeOf, type Job, type Project, type Resume } from "./resume";
import { wrap } from "./wrap";

const WIDTH = 72;
const INDENT = "  ";

/** Text broken into lines that fit the width, each one indented. */
function indented(text: string, indent: string): string[] {
  return wrap(text, WIDTH - indent.length).map((line) => indent + line);
}

/** A highlight: a dash, then the sentence. Its later lines line up under it. */
function highlightLines(text: string, indent: string): string[] {
  return wrap(plainText(text), WIDTH - indent.length - 2).map(
    (line, index) => indent + (index === 0 ? "- " : "  ") + line,
  );
}

function projectLines(project: Project): string[] {
  // The role and the note, joined by a bar. The page joins them by a bullet.
  const about = [...project.roles, project.summary ?? ""]
    .filter((part) => part !== "")
    .join(" | ");
  return [
    INDENT + project.name,
    ...(about === "" ? [] : [INDENT + about]),
    "",
    ...project.highlights.flatMap((text) => highlightLines(text, INDENT)),
  ];
}

function jobLines(job: Job): string[] {
  return [
    job.location === undefined ? job.name : `${job.name} | ${job.location}`,
    job.position,
    rangeOf(job),
    "",
    ...job.highlights.flatMap((text) => highlightLines(text, "")),
    ...job.projects.flatMap((project) => ["", ...projectLines(project)]),
  ];
}

/** The whole resume as plain text, ending with one line break. */
export function renderResumeText(resume: Resume): string {
  const rule = "=".repeat(WIDTH);
  const lines = [
    rule,
    resume.name,
    resume.label,
    "",
    resume.availability === undefined
      ? resume.location
      : `${resume.location} (${resume.availability})`,
    resume.email,
    resume.url,
    ...resume.profiles.map((profile) => profile.url),
    rule,
    "",
    "SUMMARY",
    "",
    ...wrap(resume.summary, WIDTH),
    "",
    "CORE TECHNICAL STACK",
    "",
    ...resume.skills.flatMap((skill) => [
      skill.name,
      ...indented(
        skill.keywords.join(", ") +
          (skill.note === undefined ? "" : ` (${skill.note})`),
        INDENT,
      ),
    ]),
    "",
    "PROFESSIONAL EXPERIENCE",
    ...resume.jobs.flatMap((job) => ["", ...jobLines(job)]),
    "",
    rule,
  ];
  return lines.join("\n") + "\n";
}
