// Reads the samples the MCP server hands out, at build time, from this
// repo. Each sample folder under samples/ has a site.json that lists its
// files. Only those files go in, byte for byte, with a SHA-256 of each.
// These are the same files the samples' own CI runs, so what an agent
// gets can't drift from what was tested.
//
// It also notes which jobs have a scene drawn on the site, from the
// names of the files in site/src/jobs that match a job.
//
// The build stops, and serves nothing, on a path outside the sample, a
// link, a file named like a secret, a private key, a file that is not
// UTF-8 text, or files that are too large. Run it as a script to write
// src/generated/bundle.json, which the Worker imports.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildItems } from "../site/src/data/build-items.ts";
import type { Bundle, Sample, SampleFile } from "./src/bundle-types.ts";

/** The largest one file may be, in bytes. */
export const FILE_LIMIT = 64 * 1024;
/** The largest all files together may be, in bytes. */
export const TOTAL_LIMIT = 512 * 1024;

const JOBS = new Set(buildItems.map((item) => item.id));
const PLAIN_PATH = /^(?!\/)(?!.*\\)(?!.*(^|\/)\.\.?(\/|$))[^\0]+$/;
const SECRET_NAME =
  /(^|\/)(\.env(\.(?!example$)[^/]*)?|id_(rsa|dsa|ecdsa|ed25519)[^/]*|[^/]*\.(pem|key|p12|pfx|jks|keystore))$/i;
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

/** The files one site.json lists, read from its folder, with paths under prefix. */
function readList(
  folder: string,
  list: unknown[],
  where: string,
  prefix: string,
  seen: Set<string>,
): SampleFile[] {
  return list.map((entry: unknown) => {
    const listed = isRecord(entry) ? entry.path : entry;
    if (typeof listed !== "string" || !PLAIN_PATH.test(listed)) {
      throw new Error(
        `${where}: ${JSON.stringify(listed)} is not a plain path inside the sample.`,
      );
    }
    const path = `${prefix}${listed}`;
    if (seen.has(path)) throw new Error(`${where} lists ${path} twice.`);
    seen.add(path);
    if (SECRET_NAME.test(path)) {
      throw new Error(`${where}: ${path} looks like a secret. Leave it out.`);
    }
    const full = join(folder, listed);
    if (!existsSync(full) || !lstatSync(full).isFile()) {
      throw new Error(`${where}: ${path} is not a file in the sample.`);
    }
    const bytes = readFileSync(full);
    if (bytes.length > FILE_LIMIT) {
      throw new Error(
        `${where}: ${path} is larger than ${String(FILE_LIMIT)} bytes.`,
      );
    }
    let content: string;
    try {
      content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new Error(`${where}: ${path} is not UTF-8 text.`);
    }
    if (PRIVATE_KEY.test(content)) {
      throw new Error(`${where}: ${path} holds a private key.`);
    }
    return {
      path,
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      text: content,
    };
  });
}

function readSite(
  path: string,
  where: string,
): Record<string, unknown> & {
  files: unknown[];
} {
  const site = JSON.parse(readFileSync(path, "utf8")) as unknown;
  if (!isRecord(site) || !Array.isArray(site.files)) {
    throw new Error(`${where} needs a list named files.`);
  }
  return { ...site, files: site.files as unknown[] };
}

function readSample(folder: string, name: string): Sample {
  const where = `samples/${name}/site.json`;
  const site = readSite(join(folder, "site.json"), where);
  const job = text(site.job);
  if (job !== null && !JOBS.has(job)) {
    throw new Error(`${where}: job "${job}" is not one of the site's jobs.`);
  }
  const seen = new Set<string>();
  const files = readList(folder, site.files, where, "", seen);
  // A deploy folder may list its own files, so its infrastructure can be
  // added without touching the sample's own list.
  const deploy = join(folder, "deploy");
  if (existsSync(join(deploy, "site.json"))) {
    const deployWhere = `samples/${name}/deploy/site.json`;
    const listed = readSite(join(deploy, "site.json"), deployWhere);
    files.push(...readList(deploy, listed.files, deployWhere, "deploy/", seen));
  }
  const framework = text(site.framework);
  const language = text(site.language);
  const stack =
    text(site.stack) ??
    (framework !== null && language !== null
      ? `${framework} on ${language}`
      : null);
  return { name, title: text(site.title) ?? stack ?? name, job, stack, files };
}

const folders = (path: string): string[] =>
  existsSync(path)
    ? readdirSync(path, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
    : [];

/** Every sample with a site.json, and the drawn scenes, under this repo root. */
export function readBundle(root: string): Bundle {
  const samplesAt = join(root, "samples");
  const samples = folders(samplesAt)
    .filter((name) => existsSync(join(samplesAt, name, "site.json")))
    .map((name) => readSample(join(samplesAt, name), name));
  const total = samples
    .flatMap((sample) => sample.files)
    .reduce((sum, file) => sum + file.bytes, 0);
  if (total > TOTAL_LIMIT) {
    throw new Error(
      `The samples come to ${String(total)} bytes together, over ${String(TOTAL_LIMIT)}.`,
    );
  }
  // A drawn job is a file named for it, as prior authorization is, or a
  // folder of its own with a job.ts in it, as the jobs drawn from the kit
  // are (record 48).
  const jobsAt = join(root, "site", "src", "jobs");
  const scenes = existsSync(jobsAt)
    ? readdirSync(jobsAt, { withFileTypes: true })
        .flatMap((entry) => {
          if (entry.isDirectory()) {
            return existsSync(join(jobsAt, entry.name, "job.ts"))
              ? [entry.name]
              : [];
          }
          const name = entry.name;
          return name.endsWith(".ts") && !name.endsWith(".test.ts")
            ? [name.slice(0, -".ts".length)]
            : [];
        })
        .filter((name) => JOBS.has(name))
        .sort()
    : [];
  return { samples, scenes };
}

/** The commit the repo is at, and whether it has changes not yet committed. */
function commitOf(root: string): string | null {
  try {
    const git = (...args: string[]) =>
      execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
    const commit = git("rev-parse", "HEAD");
    if (!/^[0-9a-f]{40}$/.test(commit)) return null;
    return git("status", "--porcelain") === ""
      ? commit
      : `${commit} with local changes`;
  } catch {
    return null;
  }
}

// Run as a script: write the bundle the Worker imports, with when and
// from what it was built.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = dirname(fileURLToPath(import.meta.url));
  const root = join(here, "..");
  const bundle: Bundle = {
    ...readBundle(root),
    build: {
      commit: commitOf(root),
      builtAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    },
  };
  const out = join(here, "src", "generated", "bundle.json");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(bundle, null, 2)}\n`);
  const files = bundle.samples.reduce((n, s) => n + s.files.length, 0);
  console.log(
    `Bundled ${String(bundle.samples.length)} samples, ${String(files)} files, and ${String(bundle.scenes.length)} drawn scenes.`,
  );
}
