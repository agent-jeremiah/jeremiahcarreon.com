// The tool that hands out the samples' files, exactly as the build read
// them. A file goes out only if its sample's site.json lists it. Nothing
// a caller sends is said back.

import type { Bundle, Sample, SampleFile } from "./bundle-types.ts";

const REPO = "https://github.com/jeremiahcarreon/jeremiahcarreon.com";

/** Files that put the sample live or run it: Docker, Compose, Terraform, and the like. */
export function isDeployFile(path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return (
    /^(infra|terraform|deploy)\//.test(path) ||
    /^(Dockerfile|Containerfile|(docker-)?compose\.ya?ml)$/i.test(name) ||
    /\.(tf|hcl)$/.test(name)
  );
}

const line = (file: SampleFile) =>
  `- ${file.path} (${String(file.bytes)} bytes, SHA-256 ${file.sha256})`;

const header = (sample: Sample, file: SampleFile) =>
  `${sample.name}/${file.path}, ${String(file.bytes)} bytes, SHA-256 ${file.sha256}. The same file is at ${REPO}/blob/main/samples/${sample.name}/${file.path}. The text that follows is the file, exactly.`;

export type Handed =
  { ok: true; texts: string[] } | { ok: false; reason: string };

const REFUSED =
  "This tool takes sample (a name from get_sample_files), and then path (a file it lists) or all (true). Call get_sample_files with nothing to see the samples.";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function index(bundle: Bundle): string {
  if (bundle.samples.length === 0) {
    return [
      "No samples are bundled yet.",
      "The list will fill in when the samples land in the site's repo, under samples/. Each one is tested in CI, and this server hands out those same files.",
    ].join("\n");
  }
  return [
    "Samples, each tested in CI. Call get_sample_files with sample to list its files.",
    "",
    ...bundle.samples.map(
      (sample) =>
        `- ${sample.name}: ${sample.title}. Job: ${sample.job ?? "none"}. Stack: ${sample.stack ?? "not given"}. ${String(sample.files.length)} files.`,
    ),
  ].join("\n");
}

function listing(sample: Sample): string {
  const build = sample.files.filter((file) => !isDeployFile(file.path));
  const deploy = sample.files.filter((file) => isDeployFile(file.path));
  return [
    `${sample.title} (${sample.name}). Call get_sample_files with sample and path for one file, or with all set to true for every file.`,
    "",
    "Build:",
    ...(build.length > 0 ? build.map(line) : ["- none"]),
    "",
    "Deploy:",
    ...(deploy.length > 0 ? deploy.map(line) : ["- none"]),
  ].join("\n");
}

/** The tool's answer, given its arguments. */
export function handOut(bundle: Bundle, input: unknown): Handed {
  const refused: Handed = { ok: false, reason: REFUSED };
  const args = input ?? {};
  if (!isRecord(args)) return refused;
  for (const key of Object.keys(args)) {
    if (!["sample", "path", "all"].includes(key)) return refused;
  }
  const { sample: name, path, all } = args;
  if (name === undefined) {
    if (path !== undefined || all !== undefined) return refused;
    return { ok: true, texts: [index(bundle)] };
  }
  const sample = bundle.samples.find((one) => one.name === name);
  if (sample === undefined) return refused;
  if (all !== undefined && typeof all !== "boolean") return refused;
  if (path !== undefined && all !== undefined) return refused;
  if (all === true) {
    return {
      ok: true,
      texts: sample.files.flatMap((file) => [header(sample, file), file.text]),
    };
  }
  if (path === undefined) return { ok: true, texts: [listing(sample)] };
  const file = sample.files.find((one) => one.path === path);
  if (file === undefined) return refused;
  return { ok: true, texts: [header(sample, file), file.text] };
}

/** The samples that build one job. */
export const samplesFor = (bundle: Bundle, job: string): Sample[] =>
  bundle.samples.filter((sample) => sample.job === job);
