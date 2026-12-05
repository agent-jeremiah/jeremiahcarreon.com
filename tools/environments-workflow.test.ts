import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";
import { readWanted } from "./environments.ts";

// The daily job that asks GitHub about the environments and the release
// lock, and the file that lists the environments. These tests read the
// real files. No test uses the network.

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const record = (value: unknown): Json => (isRecord(value) ? value : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

const top = join(import.meta.dirname, "..");
const workflows = join(top, ".github", "workflows");
const read = (path: string) =>
  existsSync(join(top, path)) ? readFileSync(join(top, path), "utf8") : "";

const workflow = (name: string): Json => {
  const parsed: unknown = parse(read(`.github/workflows/${name}`));
  return record(parsed);
};

const wanted = () => {
  const found = readWanted(read("infra/github/environments.json"));
  if (!found.ok) throw new Error(found.why);
  return found.wanted;
};

/** Every environment that any job of any workflow names. */
function named(): string[] {
  const names = new Set<string>();
  for (const file of readdirSync(workflows)) {
    for (const job of Object.values(record(workflow(file).jobs))) {
      const environment = record(job).environment;
      const name =
        typeof environment === "string"
          ? environment
          : text(record(environment).name);
      if (name !== "") names.add(name);
    }
  }
  return [...names].sort();
}

describe("the file that lists the environments", () => {
  test("lists every environment a workflow names, and no other", () => {
    expect(named()).toEqual(["production", "zone-apply", "zone-report"]);
    expect(
      wanted()
        .environments.map((environment) => environment.name)
        .sort(),
    ).toEqual(named());
  });

  test("says main is the one branch that may use them", () => {
    expect(wanted().branch).toBe("main");
  });

  test("gives each one a reason in one or two plain sentences", () => {
    for (const { name, why } of wanted().environments) {
      expect(why, name).toMatch(/^[A-Z][^.;]*\.(?: [A-Z][^.;]*\.)?$/);
      expect(why.includes(String.fromCharCode(0x2014)), name).toBe(false);
      expect(why, name).not.toContain(";");
    }
  });
});

describe("the daily job", () => {
  const file = () => workflow("environments.yml");
  const jobs = () => record(file().jobs);
  const job = () => record(jobs().check);
  const steps = () => list(job().steps).map(record);
  const pinned = (action: string) => new RegExp(`^${action}@[0-9a-f]{40}$`);

  test("runs once a day and when started by hand, and on nothing else", () => {
    const on = record(file().on);
    expect(Object.keys(on).sort()).toEqual(["schedule", "workflow_dispatch"]);
    const crons = list(on.schedule).map((entry) => text(record(entry).cron));
    expect(crons).toHaveLength(1);
    expect(crons[0]).toMatch(/^[0-5]?[0-9] ([01]?[0-9]|2[0-3]) \* \* \*$/);
  });

  test("does not start in the same minute as another daily job", () => {
    const mine = text(record(list(record(file().on).schedule)[0]).cron);
    expect(mine).toMatch(/^[0-9]+ [0-9]+ \* \* \*$/);
    const others = readdirSync(workflows)
      .filter((name) => name !== "environments.yml")
      .flatMap((name) =>
        list(record(workflow(name).on).schedule).map((entry) =>
          text(record(entry).cron),
        ),
      );
    expect(others.length).toBeGreaterThanOrEqual(2);
    expect(others).not.toContain(mine);
  });

  test("may read the repo, and nothing more", () => {
    expect(file().permissions).toEqual({ contents: "read" });
    expect(job().permissions).toBeUndefined();
  });

  test("is one job on a pinned image, with a time limit, and it uses no environment and no secret", () => {
    expect(Object.keys(jobs())).toEqual(["check"]);
    expect(job()["runs-on"]).toBe("ubuntu-24.04");
    expect(job()["timeout-minutes"]).toBe(5);
    expect(job().environment).toBeUndefined();
    expect(read(".github/workflows/environments.yml")).not.toContain(
      "secrets.",
    );
  });

  test("has three steps: check out, install Node.js, run the check", () => {
    expect(steps()).toHaveLength(3);
    const [checkout, node, run] = steps();
    expect(text(checkout?.uses)).toMatch(pinned("actions/checkout"));
    expect(record(checkout?.with)["persist-credentials"]).toBe(false);
    expect(text(node?.uses)).toMatch(pinned("actions/setup-node"));
    expect(record(node?.with)).toEqual({
      "node-version-file": ".node-version",
      "package-manager-cache": false,
    });
    expect(text(run?.run)).toBe("node tools/check-environments.ts");
  });

  test("uses the same pinned actions as CI", () => {
    const ci = list(record(record(workflow("ci.yml").jobs).ci).steps).map(
      record,
    );
    const usedBy = (prefix: string) =>
      text(ci.find((step) => text(step.uses).startsWith(prefix))?.uses);
    expect(text(steps()[0]?.uses)).toBe(usedBy("actions/checkout@"));
    expect(text(steps()[1]?.uses)).toBe(usedBy("actions/setup-node@"));
  });

  test("installs no packages, and no step may fail quietly", () => {
    expect(steps()).toHaveLength(3);
    for (const step of steps()) {
      expect(text(step.run)).not.toMatch(/pnpm|npm |npx|yarn/);
      expect(Object.keys(step)).not.toContain("continue-on-error");
      expect(Object.keys(step)).not.toContain("if");
    }
  });

  test("only the last step is handed a token, and it is this run's own, which may only read", () => {
    expect(steps()).toHaveLength(3);
    for (const step of steps().slice(0, 2)) {
      expect(step.env).toBeUndefined();
    }
    expect(steps()[2]?.env).toEqual({ GITHUB_TOKEN: "${{ github.token }}" });
  });
});

describe("the tool the job runs", () => {
  test("imports nothing but Node.js and files next to it, so the job needs no install", () => {
    const seen = new Set<string>();
    const follow = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const source = read(`tools/${file}`);
      expect(source, file).not.toBe("");
      for (const [, from] of source.matchAll(
        /^import (?:type )?[^;]*? from "([^"]+)";$/gms,
      )) {
        if (from === undefined || from.startsWith("node:")) continue;
        expect(from, `${file} imports ${from}`).toMatch(/^\.\/[a-z-]+\.ts$/);
        follow(from.slice(2));
      }
    };
    follow("check-environments.ts");
    expect([...seen].sort()).toEqual([
      "check-environments.ts",
      "environments-command.ts",
      "environments.ts",
      "hide-addresses.ts",
    ]);
  });
});
