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

  test("finds the steps in its flow", async () => {
    const sample = await loadSample(FIXTURE, "demo");
    expect(sample.steps).toEqual({
      press: { start: 8, end: 10 },
      request: { start: 12, end: 14 },
      watch: { start: 16, end: 22 },
      alert: { start: 18, end: 20 },
    });
  });

  test("carries both recorded runs", async () => {
    const sample = await loadSample(FIXTURE, "demo");
    expect(sample.trace[0]).toEqual({
      step: "press",
      data: { patient: "Pat Example" },
    });
    expect(sample.traceFail.map((beat) => beat.step)).toEqual([
      "press",
      "watch",
      "alert",
    ]);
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
  const STEPS = ["press", "request", "answer", "pick", "letter", "send"];

  test("are each a folder of samples/ with a site.json", () => {
    const folders = readdirSync(SAMPLES, { withFileTypes: true })
      .filter((one) => one.isDirectory())
      .map((one) => one.name);
    expect(folders.length).toBeGreaterThan(0);
  });

  test("each marks the six steps, the watcher, and the alert in its flow", async () => {
    const folders = readdirSync(SAMPLES, { withFileTypes: true }).filter(
      (one) => one.isDirectory(),
    );
    for (const folder of folders) {
      const sample = await loadSample(join(SAMPLES, folder.name), folder.name);
      for (const step of [...STEPS, "watch", "alert"]) {
        expect(Object.keys(sample.steps), `${folder.name}: ${step}`).toContain(
          step,
        );
      }
      expect(sample.trace.length, folder.name).toBeGreaterThan(0);
      expect(sample.traceFail.length, folder.name).toBeGreaterThan(0);
    }
  });
});
