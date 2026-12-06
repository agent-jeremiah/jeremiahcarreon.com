// The job folders in src/jobs, for the browser tests. The build finds
// them with import.meta.glob, in src/kit/folders.ts. Playwright does not
// run that, so this finds them the plain way: each folder that holds a
// job.ts. A test of src/kit/folders.ts checks the two lists agree.

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { KitJob } from "../src/kit/script";

const JOBS = join(import.meta.dirname, "..", "src", "jobs");

const names = readdirSync(JOBS, { withFileTypes: true })
  .filter((one) => one.isDirectory())
  .map((one) => one.name)
  .filter((name) => existsSync(join(JOBS, name, "job.ts")))
  .sort();

/** Every job folder's job, in the order of the folders' names. */
export const FOLDERS: readonly KitJob[] = await Promise.all(
  names.map(
    async (name) =>
      ((await import(join(JOBS, name, "job.ts"))) as { default: KitJob })
        .default,
  ),
);

/** The jobs drawn from the kit whose switch is on, so their page plays them. */
export const DRAWN_FOLDERS: readonly KitJob[] = FOLDERS.filter((job) => job.on);

/** The ids of the jobs drawn from the kit and switched on. */
export const DRAWN = new Set(DRAWN_FOLDERS.map((job) => job.id));

/** A job's step, as the player numbers it from 1, with its caption. */
export function stepOf(job: KitJob, id: string) {
  const at = job.script.beats.findIndex((beat) => beat.id === id);
  const beat = at < 0 ? undefined : job.script.beats.at(at);
  if (beat === undefined) throw new Error(`${job.id} has no step ${id}.`);
  return { number: at + 1, caption: beat.caption };
}

/** The name on the plate of the station a job's first step happens at. */
export function firstStation(job: KitJob): string {
  const at = job.script.beats.at(0)?.at;
  const member = job.script.cast.find((one) => one.id === at);
  if (member === undefined) throw new Error(`${job.id} has no first step.`);
  return member.label;
}
