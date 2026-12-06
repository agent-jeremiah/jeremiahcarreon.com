// Reads each sample in samples/ at build time, for the code view. It
// colors the code here, with the theme's colors as classes, so the
// browser gets no coloring library. What it reads is the code CI ran.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { codeToTokens } from "shiki";
import {
  classOfColor,
  parseSite,
  parseTrace,
  stepRanges,
  type Range,
  type TraceBeat,
} from "./code-sample";

/**
 * The samples folder at the root of the repo. The build and the tests
 * both run from site/. A path from this file would point inside the
 * build's bundle.
 */
export const SAMPLES = join(process.cwd(), "..", "samples");

/** A line of code, as colored pieces: a class, and the text. */
export type CodeLine = [string, string][];

export interface CodeFile {
  path: string;
  title: string;
  lines: CodeLine[];
}

export interface Sample {
  id: string;
  language: string;
  framework: string;
  beta: boolean;
  flow: string;
  files: CodeFile[];
  /** Where each marked step is in the flow. */
  steps: Record<string, Range>;
  trace: TraceBeat[];
  traceFail: TraceBeat[];
  run: string;
  test: string;
}

const LANGS: Record<string, string> = {
  ".php": "php",
  ".go": "go",
  ".rs": "rust",
  ".ts": "typescript",
  ".js": "javascript",
  ".json": "json",
  ".yaml": "yaml",
  ".yml": "yaml",
  ".tf": "hcl",
};

async function color(text: string, path: string): Promise<CodeLine[]> {
  const lang = LANGS[extname(path)] ?? "text";
  const { tokens } = await codeToTokens(text, {
    lang: lang as "php",
    theme: "github-dark",
  });
  return tokens.map((line) => {
    const pieces: CodeLine = [];
    for (const token of line) {
      const kind = classOfColor(token.color);
      const last = pieces.at(-1);
      // Pieces of the same color join, so a line has few of them.
      if (last !== undefined && last[0] === kind) last[1] += token.content;
      else pieces.push([kind, token.content]);
    }
    return pieces;
  });
}

const read = (folder: string, path: string) =>
  readFileSync(join(folder, path), "utf8");

/** One sample, read, colored, and with its steps found. */
export async function loadSample(folder: string, id: string): Promise<Sample> {
  const site = parseSite(JSON.parse(read(folder, "site.json")));
  const files: CodeFile[] = [];
  for (const file of site.files) {
    const text = read(folder, file.path).replace(/\n$/, "");
    files.push({ ...file, lines: await color(text, file.path) });
  }
  const flow = read(folder, site.flow).replace(/\n$/, "").split("\n");
  const trace = (name: string) =>
    existsSync(join(folder, name)) ? parseTrace(read(folder, name)) : [];
  return {
    id,
    language: site.language,
    framework: site.framework,
    beta: site.beta,
    flow: site.flow,
    files,
    steps: stepRanges(flow),
    trace: trace("trace.json"),
    traceFail: trace("trace-fail.json"),
    run: site.run,
    test: site.test,
  };
}

/** The ids of the samples in samples/, each a folder with a site.json. */
export function sampleIds(): string[] {
  if (!existsSync(SAMPLES)) return [];
  return orderSamples(
    readdirSync(SAMPLES, { withFileTypes: true })
      .filter((one) => one.isDirectory())
      .filter((one) => existsSync(join(SAMPLES, one.name, "site.json")))
      .map((one) => one.name),
  );
}

/**
 * A sample's name on its tab: "Laravel on PHP". When the framework's name
 * already says the language, as "Laravel Go" does, it says it once.
 */
export function sampleLabel(sample: {
  framework: string;
  language: string;
}): string {
  return sample.framework.endsWith(` ${sample.language}`)
    ? sample.framework
    : `${sample.framework} on ${sample.language}`;
}

/** The sample the job is built in. It always comes first. */
const FIRST = "laravel-php";

/**
 * Laravel on PHP first, then the rest by name. Go and Rust are beta ports,
 * so they never lead, even though their names sort before PHP's.
 */
export function orderSamples(names: string[]): string[] {
  const rest = names.filter((name) => name !== FIRST).sort();
  return names.includes(FIRST) ? [FIRST, ...rest] : rest;
}

/** Every sample, for the page. */
export async function loadSamples(): Promise<Sample[]> {
  const ids = sampleIds();
  return Promise.all(ids.map((id) => loadSample(join(SAMPLES, id), id)));
}
