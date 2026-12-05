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
  const { agent, owner, run, merge } = input;
  if (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(agent)) {
    throw new Error("The agent's account is not a plain name.");
  }
  if (owner.trim() === "") throw new Error("The owner's name is empty.");
  if (run !== undefined && !/^[0-9]+$/.test(run.id)) {
    throw new Error("The run's number is not a number.");
  }
  if (
    merge !== undefined &&
    (!Number.isInteger(merge.number) || merge.number <= 0)
  ) {
    throw new Error(
      "The pull request's number is not a whole number above zero.",
    );
  }

  const lines: SignOffLine[] = [
    {
      step: "Packed by",
      who: "AI coding agent",
      proof: { text: agent, href: `https://github.com/${agent}` },
    },
  ];
  if (run !== undefined) {
    lines.push({
      step: "Checked by",
      who: "CI",
      proof: { text: `run ${run.id}`, href: run.url },
    });
  }
  // The review gate holds, before any deploy, that the owner's account
  // approved the pull request's last commit. So a build that is the
  // merge of a pull request was released on that approval.
  if (merge !== undefined) {
    lines.push({
      step: "Released by",
      who: owner,
      proof: {
        text: `approved pull request ${String(merge.number)}`,
        href: merge.url,
      },
    });
  }
  return lines;
}
