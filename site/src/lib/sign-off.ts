// The sign-off under the home page's label: who packed this build, who
// checked it, and who released it. Paperwork records who did what.
//
// Each line is shown only when its fact is known. A build that this
// repo's CI did not make has no "Checked by". A build that is not the
// merge of an approved pull request has no "Released by".

export interface SignOffInput {
  /** The agent's account on GitHub. */
  agent: string;
  /** The owner's name. */
  owner: string;
  /** The CI run that made the build, when this repo's CI made it. */
  run: { id: string; url: string } | undefined;
  /** The pull request the build is the merge of, when it is one. */
  merge: { number: number; url: string } | undefined;
}

export interface SignOffLine {
  /** What was done, such as "Packed by". */
  step: string;
  /** Who did it. */
  who: string;
  /** Where a visitor can see it for themselves. */
  proof: { text: string; href: string };
}

/** The lines of the sign-off, in order. */
export function signOff(input: SignOffInput): SignOffLine[] {
  return [
    {
      step: `Not written yet: ${input.agent}`,
      who: input.owner,
      proof: { text: "", href: "" },
    },
  ];
}
