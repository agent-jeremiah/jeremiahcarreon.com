import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { buildItems } from "../data/build-items";
import { FOLDERS, folderOf, stillOf } from "./folders";
import { KIT, STATES } from "./kit";
import { compileJob, kitFor, VERBS } from "./script";

// Each job drawn from the kit lives in its own folder, src/jobs/<id>/, and
// the build finds the folders by itself. So a job's pull request touches
// no shared file, and dropping a job means deleting its folder. Decision
// record 48 says why.

const JOBS = join(import.meta.dirname, "..", "jobs");
const onDisk = readdirSync(JOBS, { withFileTypes: true })
  .filter((one) => one.isDirectory())
  .map((one) => one.name)
  .sort();

describe("the job folders", () => {
  test("the build finds every folder in src/jobs by itself, and each job's id is its folder's name", () => {
    expect(onDisk.length).toBeGreaterThan(0);
    expect(FOLDERS.map((job) => job.id)).toEqual(onDisk);
    for (const id of onDisk) expect(folderOf(id)?.id).toBe(id);
    expect(folderOf("no-such-job")).toBeUndefined();
  });

  test("each job is one the site lists", () => {
    const ids = buildItems.map((item) => item.id);
    for (const job of FOLDERS) expect(ids).toContain(job.id);
  });

  test("each folder holds its job, its drawings, its look, its still, and its own tests", () => {
    for (const { id } of FOLDERS) {
      for (const file of [
        "job.ts",
        "drawings.ts",
        "job.css",
        "still.webp",
        `${id}.test.ts`,
        `${id}.spec.ts`,
      ]) {
        expect(existsSync(join(JOBS, id, file)), `${id}/${file}`).toBe(true);
      }
    }
  });

  test("a job's own objects keep the kit's contract, and take no name the kit or another job has", () => {
    const taken = new Set(Object.keys(KIT));
    for (const job of FOLDERS) {
      for (const [name, object] of Object.entries(job.objects ?? {})) {
        expect(taken.has(name), `${job.id}: ${name}`).toBe(false);
        taken.add(name);
        expect(object.width, name).toBeGreaterThan(0);
        expect(object.anchor, name).toBeGreaterThanOrEqual(0);
        expect(object.anchor, name).toBeLessThanOrEqual(object.width);
        expect(object.height ?? 0, name).toBeGreaterThan(0);
        expect(object.shot?.sx ?? 460, name).toBeLessThanOrEqual(
          2 * (object.height ?? 0),
        );
        expect(Object.keys(object.points).sort(), name).toEqual(["in", "out"]);
        expect(Object.keys(object.states).sort(), name).toEqual(
          [...STATES].sort(),
        );
        expect(object.line.length, name).toBeGreaterThan(10);
      }
    }
  });

  test("a job's own job kind takes no name the kit or another job has", () => {
    const taken = new Set(["sheet"]);
    for (const job of FOLDERS) {
      for (const name of Object.keys(job.kinds ?? {})) {
        expect(taken.has(name), `${job.id}: ${name}`).toBe(false);
        taken.add(name);
      }
    }
  });

  test("every verb a job's script uses is a shared one or the job's own", () => {
    for (const job of FOLDERS) {
      const allowed = [...VERBS, ...Object.keys(job.verbs ?? {})];
      const used = [
        ...job.script.beats.map((beat) => beat.verb),
        ...(job.script.troubles ?? []).flatMap((trouble) =>
          trouble.beats.map((beat) => beat.verb),
        ),
      ];
      for (const verb of used) expect(allowed, job.id).toContain(verb);
    }
  });

  test("each compiles from its folder alone, with every station drawn from its full kit", () => {
    for (const job of FOLDERS) {
      const scene = compileJob(job);
      expect(scene.steps.length, job.id).toBe(job.script.beats.length);
      const kit = kitFor(job);
      for (const member of job.script.cast) {
        expect(Object.hasOwn(kit, member.object), member.object).toBe(true);
      }
    }
  });

  test("each says the step its link preview picture stops at, and it is one of its steps", () => {
    for (const job of FOLDERS) {
      expect(
        job.script.beats.map((beat) => beat.id),
        job.id,
      ).toContain(job.preview);
    }
  });

  test("each job's still is served from its folder, and a job with no folder has none", () => {
    for (const job of FOLDERS) {
      expect(stillOf(job.id), job.id).toMatch(/\.webp$/);
    }
    expect(stillOf("no-such-job")).toBeUndefined();
  });
});
