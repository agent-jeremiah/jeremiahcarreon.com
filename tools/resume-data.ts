export interface ResumeRules {
  /** The one email address the resume may hold. */
  publicEmail: string;
  /** What the location's region must read. */
  region: string;
  /** The characters the site's font holds, as Unicode ranges. */
  fontCharacters: string;
}

/** Reads the list of characters from the script that builds the font. Not written yet. */
export function fontCharactersFrom(script: string): string {
  return `Not written yet (${String(script.length)} characters).`;
}

/** Lists what is wrong with a resume data file. Not written yet. */
export function checkResumeData(data: unknown, rules: ResumeRules): string[] {
  return [`Not written yet: ${typeof data}, ${rules.region}.`];
}
