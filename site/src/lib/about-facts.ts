// Facts a recruiter or a client asks first, for the About section: the
// work I want, where I work from, and when I am free. Each takes its
// words from the site's data, so they can't drift from the rest of the
// site. The terms are in the profile. The availability is in the resume.
// No data says when I am free, so that fact has no value and does not
// show. Nothing here is a guess.

export interface Fact {
  label: string;
  /** Words from the site's data. None when no data states it. */
  value?: string;
}

/** Where each fact's words come from. */
export interface FactSources {
  /** The profile's terms, such as "Full time or contract." */
  terms: string;
  /** The resume's availability, if it gives one. */
  availability: string | undefined;
}

export function aboutFacts(sources: FactSources): Fact[] {
  const where = sources.availability;
  return [
    { label: "Work I want", value: sources.terms },
    where === undefined
      ? { label: "Where I work from" }
      : { label: "Where I work from", value: where },
    // No data states it. It waits on my own words.
    { label: "When I am free" },
  ];
}

export interface FactLine {
  label: string;
  text: string;
}

/** The lines to show: each fact with a value. With the switch off, none. */
export function factLines(facts: readonly Fact[], on: boolean): FactLine[] {
  if (!on) return [];
  return facts.flatMap((fact) => {
    const text = fact.value?.trim() ?? "";
    return text === "" ? [] : [{ label: fact.label, text }];
  });
}
