export interface BuildInput {
  commit: string;
  dirty: boolean;
  env: Record<string, string | undefined>;
  now: Date;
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

/** Turns what is known at build time into what the receipt prints. */
export function describeBuild(input: BuildInput): BuildInfo {
  void input;
  throw new Error("Not written yet.");
}
