import { describe, expect, test } from "vitest";
import {
  blueprintRows,
  drawnScenes,
  isDeployFile,
  PART_NAMES,
  PARTS,
  sampleInfo,
  type Inputs,
} from "./blueprints.ts";

const repo = "https://github.com/someone/site";
const items = [
  { id: "alpha", title: "Alpha" },
  { id: "beta", title: "Beta" },
  { id: "gamma", title: "Gamma" },
];
const none: Inputs = { scenes: [], samples: [], guided: {}, repo };

/** The parts of each row that are ready, with their links. */
const ready = (inputs: Inputs) =>
  blueprintRows(items, inputs).map((row) => [
    row.id,
    row.cells.filter((cell) => cell.href !== undefined),
  ]);

describe("the five parts", () => {
  test("are Watch, Read, Build, Deploy, and Operate, in that order", () => {
    expect(PARTS.map((part) => PART_NAMES[part])).toEqual([
      "Watch",
      "Read",
      "Build",
      "Deploy",
      "Operate",
    ]);
  });
});

describe("the rows", () => {
  test("are the jobs, in the order given, each with all five parts", () => {
    const rows = blueprintRows(items, none);
    expect(rows.map((row) => [row.id, row.title])).toEqual([
      ["alpha", "Alpha"],
      ["beta", "Beta"],
      ["gamma", "Gamma"],
    ]);
    for (const row of rows) {
      expect(row.cells.map((cell) => cell.part)).toEqual([...PARTS]);
    }
  });

  test("mark nothing when nothing is ready", () => {
    expect(ready(none)).toEqual([
      ["alpha", []],
      ["beta", []],
      ["gamma", []],
    ]);
  });
});

describe("a part is ready", () => {
  test("Watch, when the job's scene is drawn, and it links to the job's page", () => {
    expect(ready({ ...none, scenes: ["beta"] })).toEqual([
      ["alpha", []],
      ["beta", [{ part: "watch", href: "/job/beta" }]],
      ["gamma", []],
    ]);
  });

  test("Read, when a sample's site.json names the job, and it links to the sample's folder", () => {
    const samples = [
      { name: "beta-php", job: "beta", files: ["app/Run.php"] },
      { name: "loose", files: ["app/Other.php"] },
    ];
    expect(ready({ ...none, samples })).toEqual([
      ["alpha", []],
      ["beta", [{ part: "read", href: `${repo}/tree/main/samples/beta-php` }]],
      ["gamma", []],
    ]);
  });

  test("Build, only when the job has a guided build, and it links to where that starts", () => {
    expect(
      ready({ ...none, guided: { gamma: "https://example.org/start" } }),
    ).toEqual([
      ["alpha", []],
      ["beta", []],
      ["gamma", [{ part: "build", href: "https://example.org/start" }]],
    ]);
  });

  test("Deploy, when a sample for the job lists a file that puts it live, and it links to that file", () => {
    const samples = [
      { name: "a-code", job: "alpha", files: ["app/Run.php"] },
      {
        name: "a-cloud",
        job: "alpha",
        files: ["app/Run.php", "infra/aws/main.tf"],
      },
    ];
    expect(ready({ ...none, samples })[0]).toEqual([
      "alpha",
      [
        { part: "read", href: `${repo}/tree/main/samples/a-code` },
        {
          part: "deploy",
          href: `${repo}/blob/main/samples/a-cloud/infra/aws/main.tf`,
        },
      ],
    ]);
  });

  test("Operate, never yet, since no job has its own", () => {
    const all: Inputs = {
      scenes: ["alpha"],
      samples: [{ name: "s", job: "alpha", files: ["compose.yaml"] }],
      guided: { alpha: "/start" },
      repo,
    };
    const row = blueprintRows(items, all)[0];
    expect(row.cells.map((cell) => [cell.part, cell.href])).toEqual([
      ["watch", "/job/alpha"],
      ["read", `${repo}/tree/main/samples/s`],
      ["build", "/start"],
      ["deploy", `${repo}/blob/main/samples/s/compose.yaml`],
      ["operate", undefined],
    ]);
  });
});

describe("a file that puts a sample live", () => {
  test.each([
    "infra/aws/main.tf",
    "terraform/main.tf",
    "deploy/site.json",
    "Dockerfile",
    "docker/Containerfile",
    "compose.yaml",
    "docker-compose.yml",
    "cloud/vars.hcl",
  ])("%s is one", (path) => {
    expect(isDeployFile(path)).toBe(true);
  });

  test.each([
    "app/PriorAuth/PriorAuthRun.php",
    "app/infra/Thing.php",
    "README.md",
    "composer.json",
  ])("%s is not", (path) => {
    expect(isDeployFile(path)).toBe(false);
  });
});

describe("reading a sample's site.json", () => {
  test("takes the job it names and every file it lists, by path or as text", () => {
    expect(
      sampleInfo("one", {
        job: "alpha",
        files: [{ path: "a.php", title: "A" }, "b.tf", { title: "no path" }, 3],
      }),
    ).toEqual({ name: "one", job: "alpha", files: ["a.php", "b.tf"] });
  });

  test("with no job named, the sample is for no job", () => {
    expect(sampleInfo("two", { files: ["a.php"] })).toEqual({
      name: "two",
      files: ["a.php"],
    });
    expect(sampleInfo("three", { job: "", files: [] })).toEqual({
      name: "three",
      files: [],
    });
    expect(sampleInfo("four", null)).toEqual({ name: "four", files: [] });
  });
});

describe("the jobs whose scene is drawn", () => {
  test("a scene file of its own in src/jobs counts, by its name", () => {
    expect(drawnScenes(["../jobs/alpha.ts"], [])).toEqual(["alpha"]);
  });

  test("a test or a script beside a scene file is not a scene", () => {
    expect(
      drawnScenes(
        [
          "../jobs/alpha.ts",
          "../jobs/alpha.test.ts",
          "../jobs/alpha.script.ts",
        ],
        [],
      ),
    ).toEqual(["alpha"]);
  });

  test("every job folder whose switch is on counts, and one whose switch is off does not", () => {
    expect(
      drawnScenes(
        [],
        [
          { id: "beta", on: true },
          { id: "gamma", on: false },
          { id: "delta", on: true },
        ],
      ),
    ).toEqual(["beta", "delta"]);
  });

  test("both kinds together, the scene files first, each once", () => {
    expect(
      drawnScenes(
        ["../jobs/alpha.ts"],
        [
          { id: "beta", on: true },
          { id: "alpha", on: true },
        ],
      ),
    ).toEqual(["alpha", "beta"]);
  });
});
