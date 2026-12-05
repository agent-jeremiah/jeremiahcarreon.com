// Holds two of GitHub's settings for this repo against what they have to
// be. Neither is in a file GitHub reads, so neither can be reviewed in a
// pull request. A daily job asks GitHub about them.
//
// 1. Each environment that holds a secret lets only the main branch use
//    it. GitHub makes an environment by itself, with no rule at all, the
//    first time a job names one that is not there. So a missing
//    environment is as bad as an open one.
// 2. The package that was published last is locked: its release can't be
//    changed or deleted. Each release says in public whether it is.
//
// An answer that can't be read is never counted as fine.
//
// Nothing here knows how to reach GitHub. environments-command.ts hands
// that in, and the tests hand in a stand-in.

export interface Wanted {
  /** The one branch that may use each environment. */
  branch: string;
  environments: { name: string; why: string }[];
}

export type Read = { ok: true; wanted: Wanted } | { ok: false; why: string };

/** One question to GitHub about this repo. It fails if no answer came. */
export type Ask = (path: string) => Promise<{ status: number; body: unknown }>;

export interface GuardsInput {
  wanted: Wanted;
  ask: Ask;
  wait: (seconds: number) => Promise<void>;
  say: (line: string) => void;
}

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const BRANCH = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Reads the file that lists the environments. */
export function readWanted(text: string): Read {
  const refuse = (why: string): Read => ({ ok: false, why });
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return refuse("The file is not JSON.");
  }
  if (
    !isRecord(file) ||
    typeof file.branch !== "string" ||
    !Array.isArray(file.environments)
  ) {
    return refuse(
      "The file has to be an object with a branch and a list of environments.",
    );
  }
  for (const key of Object.keys(file)) {
    if (key !== "branch" && key !== "environments") {
      return refuse(`The file holds a key this tool does not know: ${key}.`);
    }
  }
  if (!BRANCH.test(file.branch)) {
    return refuse("The branch has to be a plain name, like main.");
  }
  const entries: unknown[] = file.environments;
  if (entries.length === 0) return refuse("The list of environments is empty.");

  const environments: Wanted["environments"] = [];
  for (const entry of entries) {
    if (!isRecord(entry)) {
      return refuse(
        "Each environment has to be an object with a name and a reason.",
      );
    }
    const { name, why } = entry;
    if (typeof name !== "string" || !NAME.test(name)) {
      return refuse(
        "An environment's name has to be small letters, digits, and dashes.",
      );
    }
    if (typeof why !== "string" || why.trim() === "") {
      return refuse(
        `The environment ${name} has no reason. Each one says in a sentence why it is held.`,
      );
    }
    for (const key of Object.keys(entry)) {
      if (key !== "name" && key !== "why") {
        return refuse(
          `The environment ${name} holds a key this tool does not know: ${key}.`,
        );
      }
    }
    if (environments.some((seen) => seen.name === name)) {
      return refuse(`The environment ${name} is listed twice.`);
    }
    environments.push({ name, why });
  }
  return { ok: true, wanted: { branch: file.branch, environments } };
}

// Three tries for each question, with these waits between them.
const WAITS = [2, 4];

type Answer = { status: number; body: unknown } | { why: string };

/** What one question came to. Only "fine" counts as fine. */
type Finding =
  | { is: "fine" | "problem"; label: string; found: string }
  | { is: "unknown"; why: string };

const fine = (label: string, found: string): Finding => ({
  is: "fine",
  label,
  found,
});
const problem = (label: string, found: string): Finding => ({
  is: "problem",
  label,
  found,
});
const unknown = (why: string): Finding => ({ is: "unknown", why });

const SHAPE = "Its answer was not in the shape the check knows.";
const statusOf = (status: number) =>
  `It answered with the status ${String(status)}.`;

/**
 * Text that did not come from this repo, kept on one line of a public log.
 * A line break in it would start a line of its own, and a line can give
 * GitHub's runner an order. So each control character becomes a space.
 */
function plain(text: string): string {
  return Array.from(text, (character) =>
    (character.codePointAt(0) ?? 0) < 0x20 ? " " : character,
  ).join("");
}

/** One line of the report: a label of ten characters, a subject, and what was found. */
const line = (label: string, subject: string, found: string) =>
  `${label.padEnd(10)}${subject}: ${found}`;

/** The branch rules in GitHub's answer, or nothing when it can't be read whole. */
function rulesIn(
  body: unknown,
): { name: string; type: "branch" | "tag" }[] | undefined {
  if (!isRecord(body) || !Array.isArray(body.branch_policies)) return undefined;
  const entries: unknown[] = body.branch_policies;
  // A count that is not the list's length means the rest is on another page.
  if (body.total_count !== entries.length) return undefined;
  const rules: { name: string; type: "branch" | "tag" }[] = [];
  for (const entry of entries) {
    if (
      !isRecord(entry) ||
      typeof entry.name !== "string" ||
      (entry.type !== "branch" && entry.type !== "tag")
    ) {
      return undefined;
    }
    rules.push({ name: entry.name, type: entry.type });
  }
  return rules;
}

/** Whether one environment lets only the branch use it. */
async function environmentFinding(
  name: string,
  branch: string,
  ask: (path: string) => Promise<Answer>,
): Promise<Finding> {
  const environment = await ask(`/environments/${name}`);
  if ("why" in environment) return unknown(environment.why);
  if (environment.status === 404) {
    return problem(
      "MISSING",
      `there is no such environment. GitHub makes one with no rule the first time a job names it, so make it by hand first, and let only ${branch} use it.`,
    );
  }
  if (environment.status !== 200) return unknown(statusOf(environment.status));
  if (!isRecord(environment.body)) return unknown(SHAPE);
  const policy = environment.body.deployment_branch_policy;
  // GitHub writes "no rule" as null. An answer that leaves the key out
  // says nothing, and falls through to the check of the shape below.
  if (policy === null) return problem("OPEN", "any branch may use it.");
  // GitHub sets exactly one of the two.
  if (
    !isRecord(policy) ||
    typeof policy.protected_branches !== "boolean" ||
    typeof policy.custom_branch_policies !== "boolean" ||
    policy.protected_branches === policy.custom_branch_policies
  ) {
    return unknown(SHAPE);
  }
  if (policy.protected_branches) {
    return problem(
      "OPEN",
      `every protected branch may use it, and not ${branch} alone.`,
    );
  }

  // The environment has rules of its own. They have to be one rule: the
  // branch, by its whole name. A pattern that the branch matches lets
  // other branches in too.
  const answer = await ask(
    `/environments/${name}/deployment-branch-policies?per_page=100`,
  );
  if ("why" in answer) return unknown(answer.why);
  if (answer.status !== 200) return unknown(statusOf(answer.status));
  const rules = rulesIn(answer.body);
  if (rules === undefined) return unknown(SHAPE);
  if (rules.length === 0) {
    return problem(
      "CLOSED",
      `no branch may use it, not even ${branch}. A job that names it can't run.`,
    );
  }
  const [only] = rules;
  if (rules.length === 1 && only?.type === "branch" && only.name === branch) {
    return fine("ok", `only ${branch} may use it.`);
  }
  const names = rules
    .map(
      (rule) => `${plain(rule.name)}${rule.type === "tag" ? " (a tag)" : ""}`,
    )
    .join(", ");
  return problem("OPEN", `these may use it: ${names}. Only ${branch} should.`);
}

// The form GitHub writes a time in. Two times in this form sort as text
// the way they sort as times.
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/**
 * The package that was published last, and whether its release is locked.
 * With no package yet, it has no tag.
 */
async function newestPackage(
  ask: (path: string) => Promise<Answer>,
): Promise<{ tag: string | undefined; locked: boolean } | { why: string }> {
  const answer = await ask("/releases?per_page=100");
  if ("why" in answer) return answer;
  if (answer.status !== 200) return { why: statusOf(answer.status) };
  if (!Array.isArray(answer.body)) return { why: SHAPE };
  const releases: unknown[] = answer.body;

  let newest: { tag: string; published: string; locked: boolean } | undefined;
  for (const release of releases) {
    if (
      !isRecord(release) ||
      typeof release.tag_name !== "string" ||
      typeof release.draft !== "boolean"
    ) {
      return { why: SHAPE };
    }
    // A draft is not published. And only a package's release has a name
    // that starts this way.
    if (release.draft || !release.tag_name.startsWith("site-")) continue;
    const published = release.published_at;
    if (typeof published !== "string" || !TIME.test(published)) {
      return { why: SHAPE };
    }
    if (newest === undefined || published > newest.published) {
      newest = {
        tag: release.tag_name,
        published,
        // Only a plain yes counts. A release that says nothing is not locked.
        locked: release.immutable === true,
      };
    }
  }
  return { tag: newest?.tag, locked: newest?.locked ?? false };
}

/**
 * Asks GitHub about each environment and about the newest package. It
 * gives 0 when all is as it has to be, 1 when something is not, and 2
 * when GitHub could not be asked.
 */
export async function checkGuards(input: GuardsInput): Promise<number> {
  const { wanted, say } = input;

  /** One question, asked up to three times. Gives the answer, or why there is none. */
  const ask = async (path: string): Promise<Answer> => {
    let why = "";
    for (let attempt = 0; attempt <= WAITS.length; attempt += 1) {
      try {
        const answer = await input.ask(path);
        // A server in trouble, or one that asks for patience, has not
        // answered the question. Anything else is an answer.
        if (answer.status < 500 && answer.status !== 429) return answer;
        why = statusOf(answer.status);
      } catch (error) {
        why = error instanceof Error ? error.message : String(error);
      }
      const wait = WAITS[attempt];
      if (wait !== undefined) await input.wait(wait);
    }
    return { why };
  };

  let problems = 0;
  let unknowns = 0;
  const report = (subject: string, finding: Finding) => {
    if (finding.is === "unknown") {
      unknowns += 1;
      say(
        line(
          "UNKNOWN",
          subject,
          `GitHub gave no answer the check could use. ${plain(finding.why)}`,
        ),
      );
      return;
    }
    if (finding.is === "problem") problems += 1;
    say(line(finding.label, subject, finding.found));
  };

  for (const { name } of wanted.environments) {
    report(name, await environmentFinding(name, wanted.branch, ask));
  }

  let packages = "the newest package is locked";
  const newest = await newestPackage(ask);
  if ("why" in newest) {
    report("releases", unknown(newest.why));
  } else if (newest.tag === undefined) {
    packages = "no package has been published yet";
    report(
      "releases",
      fine(
        "none yet",
        "no package has been published, so there is no release to hold.",
      ),
    );
  } else if (newest.locked) {
    report(
      "releases",
      fine("ok", `the newest package, ${plain(newest.tag)}, is locked.`),
    );
  } else {
    report(
      "releases",
      problem(
        "UNLOCKED",
        `the newest package, ${plain(newest.tag)}, can still be changed or deleted. Turn on "Enable release immutability" in the repo's settings.`,
      ),
    );
  }

  say("");
  const things = (count: number) =>
    `${String(count)} ${count === 1 ? "thing" : "things"}`;
  if (problems > 0) {
    const wrong = `${things(problems)} ${problems === 1 ? "is not as it has" : "are not as they have"} to be`;
    say(
      unknowns > 0
        ? `${wrong}, and ${String(unknowns)} could not be asked. The lines above say which.`
        : `${wrong}. The lines above say which.`,
    );
    return 1;
  }
  if (unknowns > 0) {
    say(`${things(unknowns)} could not be asked. The lines above say which.`);
    return 2;
  }
  say(
    `Every environment in the file lets only ${wanted.branch} use it, and ${packages}.`,
  );
  return 0;
}
