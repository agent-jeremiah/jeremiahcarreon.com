import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";

// The samples workflow runs the PHP sample's two commands in CI, exactly
// as its site.json lists them. The site prints those commands, and every
// command the site prints must run in CI as printed. These tests read the
// real files. No test uses the network or starts a container.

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
const file = (): Json => record(parse(read(".github/workflows/samples.yml")));
const site = (): Json =>
  record(JSON.parse(read("samples/laravel-php/site.json") || "{}"));
const jobs = () => record(file().jobs);
const job = () => record(jobs()["laravel-php"]);
const steps = () => list(job().steps).map(record);

const PATHS = ["samples/laravel-php/**", ".github/workflows/samples.yml"];

describe("the samples workflow", () => {
  test("runs on a pull request and a push to main, and only when the sample or this file changes", () => {
    const on = record(file().on);
    expect(Object.keys(on).sort()).toEqual(["pull_request", "push"]);
    expect(record(on.pull_request)).toEqual({ paths: PATHS });
    expect(record(on.push)).toEqual({ branches: ["main"], paths: PATHS });
  });

  test("may read the repo, and nothing more", () => {
    expect(file().permissions).toEqual({ contents: "read" });
    expect(job().permissions).toBeUndefined();
  });

  test("uses no environment and no secret", () => {
    const all = read(".github/workflows/samples.yml");
    expect(all).not.toBe("");
    expect(job().environment).toBeUndefined();
    expect(all).not.toContain("secrets.");
  });

  test("is one job with a name that says which sample it runs", () => {
    expect(Object.keys(jobs())).toEqual(["laravel-php"]);
    expect(job().name).toBe("Sample: Laravel on PHP");
    expect(job()["runs-on"]).toBe("ubuntu-24.04");
    expect(job()["timeout-minutes"]).toBeTypeOf("number");
    expect(job().if).toBeUndefined();
    expect(job().needs).toBeUndefined();
    expect(record(record(job().defaults).run)["working-directory"]).toBe(
      "samples/laravel-php",
    );
  });

  test("checks out the code with the same pinned action as CI, and keeps no token", () => {
    const ci = read(".github/workflows/ci.yml");
    const pin = /uses: (actions\/checkout@[0-9a-f]{40})/.exec(ci)?.[1];
    expect(pin).toBeDefined();
    expect(steps()[0]?.uses).toBe(pin);
    expect(steps()[0]?.with).toEqual({ "persist-credentials": false });
  });

  test("runs the run and test commands from site.json, exactly as written, in that order", () => {
    const run = text(site().run);
    const tests = text(site().test);
    expect(run).toMatch(/^docker compose run /);
    expect(tests).toMatch(/^docker compose run /);
    expect(
      steps()
        .slice(1)
        .map((step) => step.run),
    ).toEqual([run, tests]);
  });

  test("no step may fail quietly, and none has a condition or a token", () => {
    expect(steps()).toHaveLength(3);
    for (const step of steps()) {
      expect(Object.keys(step)).not.toContain("continue-on-error");
      expect(Object.keys(step)).not.toContain("if");
      expect(step.env).toBeUndefined();
    }
  });
});
