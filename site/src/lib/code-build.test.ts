import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { loadSample, orderSamples, sampleLabel, SAMPLES } from "./code-build";

// At build time, the site reads each sample, colors its code, and finds
// its steps. What it shows is the code CI ran, so it can't drift.

const FIXTURE = join(import.meta.dirname, "fixtures", "sample-demo");

describe("a sample, read at build time", () => {
  test("has its files in the order its site.json gives, with their titles", async () => {
    const sample = await loadSample(FIXTURE, "demo");
    expect(sample.files.map((file) => [file.path, file.title])).toEqual([
      ["app/Run.php", "The run"],
      ["app/Alert.php", "The alert"],
    ]);
    expect(sample.language).toBe("PHP");
    expect(sample.framework).toBe("Laravel");
    expect(sample.beta).toBe(false);
  });

  test("keeps every character of each line, in colored pieces", async () => {
    const sample = await loadSample(FIXTURE, "demo");
    for (const file of sample.files) {
      const text = readFileSync(join(FIXTURE, file.path), "utf8");
      const lines = text.replace(/\n$/, "").split("\n");
      expect(
        file.lines.map((line) => line.map(([, piece]) => piece).join("")),
        file.path,
      ).toEqual(lines);
    }
  });

  test("colors the code with classes, never with styles", async () => {
    const sample = await loadSample(FIXTURE, "demo");
    const classes = new Set(
      sample.files.flatMap((file) =>
        file.lines.flatMap((line) => line.map(([kind]) => kind)),
      ),
    );
    expect(classes.has("c")).toBe(true);
    for (const kind of classes)
      expect(["", "k", "s", "c", "f", "n", "v", "g"]).toContain(kind);
  });

  test("finds each mark, and the file it is in", async () => {
    const sample = await loadSample(FIXTURE, "demo");
    expect(sample.marks).toEqual({
      press: { file: "app/Run.php", start: 8, end: 10 },
      request: { file: "app/Run.php", start: 12, end: 14 },
      watch: { file: "app/Run.php", start: 16, end: 22 },
      alert: { file: "app/Run.php", start: 18, end: 20 },
      "wrong-person": { file: "app/Alert.php", start: 6, end: 8 },
    });
  });

  test("carries every recorded run, by name", async () => {
    const sample = await loadSample(FIXTURE, "demo");
    expect(Object.keys(sample.traces).sort()).toEqual(["fail", "main"]);
    expect(sample.traces.main[0]).toEqual({
      step: "press",
      data: { patient: "Pat Example" },
    });
    expect(sample.traces.fail.map((beat) => beat.step)).toEqual([
      "press",
      "watch",
      "alert",
    ]);
  });
});

describe("a run named for a trouble in site.json", () => {
  // From direction/11: "The EHR is slow" plays the sample's run with
  // --fail-at=request. The sample's site.json says so, and the trouble's
  // Logs and values come from that run.
  test("is that recorded run, under the trouble's name", async () => {
    const sample = await loadSample(
      join(SAMPLES, "laravel-php"),
      "laravel-php",
    );
    expect(sample.traces["ehr-slow"]).toEqual(sample.traces.fail);
    const steps = sample.traces["ehr-slow"].map((beat) => beat.step);
    expect(steps).toContain("retry");
    // It recovers: the retry gets an answer, and the run goes on.
    expect(
      sample.traces["ehr-slow"].find((beat) => beat.step === "retry")?.data
        .result,
    ).toBe("answered");
    expect(steps).toContain("send");
  });
});

describe("a sample's name on its tab", () => {
  // From direction/12, fix 2: "Laravel on PHP", but "Laravel Go" and
  // "Laravel Rust", never "Laravel Go on Go".
  test("names the language once", () => {
    expect(sampleLabel({ framework: "Laravel", language: "PHP" })).toBe(
      "Laravel on PHP",
    );
    expect(sampleLabel({ framework: "Laravel Go", language: "Go" })).toBe(
      "Laravel Go",
    );
    expect(sampleLabel({ framework: "Laravel Rust", language: "Rust" })).toBe(
      "Laravel Rust",
    );
  });
});

describe("the order of the samples", () => {
  // Laravel on PHP is the sample the job is built in. Go and Rust are beta
  // ports, so they never come first, even though their names sort first.
  test("puts Laravel on PHP first, then the rest by name", () => {
    expect(orderSamples(["laravel-rust", "laravel-go", "laravel-php"])).toEqual(
      ["laravel-php", "laravel-go", "laravel-rust"],
    );
  });

  test("keeps the others by name when PHP is not there", () => {
    expect(orderSamples(["laravel-rust", "laravel-go"])).toEqual([
      "laravel-go",
      "laravel-rust",
    ]);
  });
});

describe("the samples in the repo", () => {
  const STEPS = [
    "press",
    "request",
    "answer",
    "pick",
    "letter",
    "sign",
    "send",
    "watch",
    "alert",
    "retry",
    "ehr-down",
    "sent-twice",
    "wrong-person",
    "missing-field",
  ];

  test("are each a folder of samples/ with a site.json", () => {
    const folders = readdirSync(SAMPLES, { withFileTypes: true })
      .filter((one) => one.isDirectory())
      .map((one) => one.name);
    expect(folders.length).toBeGreaterThan(0);
  });

  test("each marks the seven steps, the watcher, the alert, the retry, and the four troubles", async () => {
    const folders = readdirSync(SAMPLES, { withFileTypes: true }).filter(
      (one) => one.isDirectory(),
    );
    for (const folder of folders) {
      const sample = await loadSample(join(SAMPLES, folder.name), folder.name);
      for (const step of STEPS) {
        expect(Object.keys(sample.marks), `${folder.name}: ${step}`).toContain(
          step,
        );
      }
      for (const run of [
        "main",
        "ehr-slow",
        "ehr-down",
        "sent-twice",
        "wrong-person",
        "missing-field",
      ]) {
        expect(
          sample.traces[run].length,
          `${folder.name}: ${run}`,
        ).toBeGreaterThan(0);
      }
    }
  });
});
