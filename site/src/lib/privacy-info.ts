// The check the privacy note prints for the live site. Not written yet:
// this holds only the names the tests need.

export interface PrivacyCheck {
  /** The command, exactly as a visitor runs it. */
  command: string;
  /** The lines the command prints when the check holds, in order. */
  expect: string[];
}

/** The headers of an answer that would break one of the note's sentences. */
export const UNWANTED: readonly string[] = [];

/** The check for a site at this address, with these pages. */
export function describePrivacyCheck(input: {
  site: string;
  pages: readonly string[];
}): PrivacyCheck {
  return { command: `true ${String(input.pages.length)}`, expect: [] };
}
