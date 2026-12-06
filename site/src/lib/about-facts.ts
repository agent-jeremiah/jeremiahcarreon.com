// Three facts a recruiter or a client asks first, for the About section:
// the work I want, where I work from, and when I am free. I have not
// given them yet. So each has no value, the lines are behind the
// "aboutFacts" switch, and the switch is off. Nothing here is a guess.

export interface Fact {
  label: string;
  /** My own words. None until I give them. */
  value?: string;
}

export const ABOUT_FACTS: readonly Fact[] = [
  { label: "Work I want" },
  { label: "Where I work from" },
  { label: "When I am free" },
];

/** The words for a fact with no value yet. They read as empty, on purpose. */
export const NOT_GIVEN = "Not filled in yet.";

export interface FactLine {
  label: string;
  text: string;
  /** True when the line shows the empty placeholder. */
  empty: boolean;
}

/** The lines to show. With the switch off, none. */
export function factLines(facts: readonly Fact[], on: boolean): FactLine[] {
  if (!on) return [];
  return facts.map((fact) => {
    const value = fact.value?.trim() ?? "";
    return value === ""
      ? { label: fact.label, text: NOT_GIVEN, empty: true }
      : { label: fact.label, text: value, empty: false };
  });
}
