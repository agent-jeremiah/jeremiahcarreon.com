import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";

// Each code sample under samples/ has its own workflow,
// .github/workflows/sample-<name>.yml, that runs the sample's two
// commands in CI exactly as its site.json lists them. The site prints
// those commands, and every command the site prints must run in CI as
// printed. These tests read the real files. No test uses the network or
// starts a container.

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const record = (value: unknown): Json => (isRecord(value) ? value : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

const top = join(import.meta.dirname, "..");
const read = (path: string) =>
  existsSync(join(top, path)) ? readFileSync(join(top, path), "utf8") : "";

const NAME = /^sample-([a-z0-9-]+)\.yml$/;

/** The name of each sample that has a workflow, such as laravel-php. */
const withWorkflows = readdirSync(join(top, ".github", "workflows"))
  .map((file) => NAME.exec(file)?.[1])
  .filter((name): name is string => name !== undefined)
  .sort();

/** The name of each sample folder that has a site.json. */
const withSiteFiles = existsSync(join(top, "samples"))
  ? readdirSync(join(top, "samples"))
      .filter((name) => existsSync(join(top, "samples", name, "site.json")))
      .sort()
  : [];

const workflowOf = (name: string): Json =>
  record(parse(read(`.github/workflows/sample-${name}.yml`)));
const siteOf = (name: string): Json =>
  record(JSON.parse(read(`samples/${name}/site.json`) || "{}"));
const jobsOf = (name: string) => record(workflowOf(name).jobs);
const jobOf = (name: string) => record(jobsOf(name)[name]);
const stepsOf = (name: string) => list(jobOf(name).steps).map(record);

describe("the sample workflows", () => {
  test("the PHP sample has one, so these checks can't pass on nothing", () => {
    expect(withWorkflows).toContain("laravel-php");
  });

  test("every sample with a site.json has a workflow, and every workflow has a sample", () => {
    expect(withWorkflows).toEqual(withSiteFiles);
  });
});

describe.each(withWorkflows)("the workflow for samples/%s", (name) => {
  const paths = [`samples/${name}/**`, `.github/workflows/sample-${name}.yml`];

  test("runs on a pull request and a push to main, and only when the sample or this file changes", () => {
    const on = record(workflowOf(name).on);
    expect(Object.keys(on).sort()).toEqual(["pull_request", "push"]);
    expect(record(on.pull_request)).toEqual({ paths });
    expect(record(on.push)).toEqual({ branches: ["main"], paths });
  });

  test("may read the repo, and nothing more", () => {
    expect(workflowOf(name).permissions).toEqual({ contents: "read" });
    expect(jobOf(name).permissions).toBeUndefined();
  });

  test("uses no environment and no secret", () => {
    const all = read(`.github/workflows/sample-${name}.yml`);
    expect(all).not.toBe("");
    expect(jobOf(name).environment).toBeUndefined();
    expect(all).not.toContain("secrets.");
  });

  test("is one job, named for the sample, in the sample's folder", () => {
    expect(Object.keys(jobsOf(name))).toEqual([name]);
    expect(text(jobOf(name).name)).toMatch(/^Sample: Laravel /);
    expect(jobOf(name)["runs-on"]).toBe("ubuntu-24.04");
    expect(jobOf(name)["timeout-minutes"]).toBeTypeOf("number");
    expect(jobOf(name).if).toBeUndefined();
    expect(jobOf(name).needs).toBeUndefined();
    expect(record(record(jobOf(name).defaults).run)["working-directory"]).toBe(
      `samples/${name}`,
    );
  });

  test("checks out the code with the same pinned action as CI, and keeps no token", () => {
    const ci = read(".github/workflows/ci.yml");
    const pin = /uses: (actions\/checkout@[0-9a-f]{40})/.exec(ci)?.[1];
    expect(pin).toBeDefined();
    expect(stepsOf(name)[0]?.uses).toBe(pin);
    expect(stepsOf(name)[0]?.with).toEqual({ "persist-credentials": false });
  });

  test("ends with the run and test commands from site.json, exactly as written", () => {
    const run = text(siteOf(name).run);
    const tests = text(siteOf(name).test);
    expect(run).toMatch(/^docker compose run /);
    expect(tests).toMatch(/^docker compose run /);
    expect(
      stepsOf(name)
        .slice(-2)
        .map((step) => step.run),
    ).toEqual([run, tests]);
  });

  test("runs nothing else: any step between uses an action", () => {
    const between = stepsOf(name).slice(1, -2);
    for (const step of between) {
      expect(step.run).toBeUndefined();
      expect(text(step.uses)).not.toBe("");
    }
  });

  test("no step may fail quietly, and none has a condition or a token", () => {
    expect(stepsOf(name).length).toBeGreaterThanOrEqual(3);
    for (const step of stepsOf(name)) {
      expect(Object.keys(step)).not.toContain("continue-on-error");
      expect(Object.keys(step)).not.toContain("if");
      expect(step.env).toBeUndefined();
    }
  });
});
