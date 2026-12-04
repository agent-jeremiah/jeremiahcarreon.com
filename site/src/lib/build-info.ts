// The facts on the build receipt. Each is measured at build time. A value
// that can't be trusted stops the build. A value that isn't known is left
// out, and its field doesn't show.

export interface BuildInput {
  /** The commit the files were built from, as git reports it. */
  commit: string;
  /** True when the files hold changes that are not in that commit. */
  dirty: boolean;
  env: Record<string, string | undefined>;
  now: Date;
  /** The address of this site's repo on GitHub. */
  repo: string;
}

export interface BuildInfo {
  commit: string;
  short: string;
  shortGroups: string[];
  commitUrl: string;
  builtAt: string;
  shipDate: string;
  shipTime: string;
  run: { id: string; url: string } | undefined;
  dirty: boolean;
}

// prettier-ignore
const MONTHS = [
  "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
  "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
];

const two = (value: number) => String(value).padStart(2, "0");

function runOf(env: BuildInput["env"], repo: string): BuildInfo["run"] {
  if (env.GITHUB_ACTIONS !== "true") return undefined;
  const id = env.GITHUB_RUN_ID ?? "";
  if (!/^[0-9]+$/.test(id)) {
    throw new Error("GitHub Actions gave a run number that is not a number.");
  }
  // A run in a fork is not a run of this repo, so the receipt can't
  // point at it as this site's CI.
  if (`https://github.com/${env.GITHUB_REPOSITORY ?? ""}` !== repo) {
    return undefined;
  }
  return { id, url: `${repo}/actions/runs/${id}` };
}

/** Turns what is known at build time into what the receipt prints. */
export function describeBuild(input: BuildInput): BuildInfo {
  const { commit, now, repo } = input;
  if (!/^[0-9a-f]{40}$/.test(commit)) {
    throw new Error("The commit ID is not 40 hex characters.");
  }
  const short = commit.slice(0, 7);
  const month = MONTHS[now.getUTCMonth()] ?? "";
  return {
    commit,
    short,
    shortGroups: [short.slice(0, 4), short.slice(4)],
    commitUrl: `${repo}/commit/${commit}`,
    builtAt: now.toISOString().replace(/\.\d{3}Z$/, "Z"),
    shipDate: `${two(now.getUTCDate())} ${month} ${String(now.getUTCFullYear())}`,
    shipTime: `${two(now.getUTCHours())}:${two(now.getUTCMinutes())} UTC`,
    run: runOf(input.env, repo),
    dirty: input.dirty,
  };
}
