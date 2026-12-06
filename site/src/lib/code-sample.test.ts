import { describe, expect, test } from "vitest";
import { classOfColor, parseSite, parseTrace, stepRanges } from "./code-sample";

// The code view shows a real sample project, read at build time. A
// sample says what to show in its site.json, marks each step's lines in
// its flow with comments, and keeps the trace of a recorded run.

describe("step markers", () => {
  const lines = [
    "<?php", // 1
    "// step: press", // 2
    "$a = 1;", // 3
    "// end step", // 4
    "    // step: watch", // 5
    "    if ($x) {", // 6
    "        // step: alert", // 7
    "        alert();", // 8
    "        // end step", // 9
    "    }", // 10
    "    // end step", // 11
  ];

  test("give each step its lines, from its marker to its end, counted from 1", () => {
    expect(stepRanges(lines)).toEqual({
      press: { start: 2, end: 4 },
      watch: { start: 5, end: 11 },
      alert: { start: 7, end: 9 },
    });
  });

  test("read other comment styles too", () => {
    expect(stepRanges(["# step: one", "x = 1", "# end step"])).toEqual({
      one: { start: 1, end: 3 },
    });
    expect(stepRanges(["-- step: two", "-- end step"])).toEqual({
      two: { start: 1, end: 2 },
    });
  });

  test("read trouble marks too, each closed by its own end", () => {
    expect(
      stepRanges([
        "// trouble: sent-twice",
        "$seen = true;",
        "// end trouble",
        "// step: press",
        "// end step",
      ]),
    ).toEqual({
      "sent-twice": { start: 1, end: 3 },
      press: { start: 4, end: 5 },
    });
  });

  test("a trouble closed as a step, or a step as a trouble, is a mistake", () => {
    expect(() => stepRanges(["// trouble: x", "// end step"])).toThrow();
    expect(() => stepRanges(["// step: x", "// end trouble"])).toThrow();
  });

  test("a marker with no end is a mistake", () => {
    expect(() => stepRanges(["// step: press", "$a = 1;"])).toThrow(/press/);
  });

  test("an end with no marker is a mistake", () => {
    expect(() => stepRanges(["$a = 1;", "// end step"])).toThrow();
  });

  test("a step marked twice is a mistake", () => {
    expect(() =>
      stepRanges(["// step: a", "// end step", "// step: a", "// end step"]),
    ).toThrow(/twice/);
  });

  test("words that only mention a step are not a marker", () => {
    expect(stepRanges(["$s = 'the step: press';", "// a step: here"])).toEqual(
      {},
    );
  });
});

describe("a sample's site.json", () => {
  const good = {
    language: "PHP",
    framework: "Laravel",
    beta: false,
    flow: "app/Run.php",
    files: [{ path: "app/Run.php", title: "The run" }],
    run: "docker compose run --rm sample php artisan prior-auth:run",
    test: "docker compose run --rm sample php artisan test",
  };

  test("reads a good one", () => {
    expect(parseSite(good)).toEqual(good);
  });

  test("refuses a file outside the sample", () => {
    for (const path of ["../secret", "/etc/passwd", "app/../../x", ""]) {
      expect(() =>
        parseSite({ ...good, files: [{ path, title: "x" }], flow: path }),
      ).toThrow();
    }
  });

  test("may name the recorded run a trouble plays, by the run's own name", () => {
    expect(parseSite({ ...good, runs: { "ehr-slow": "fail" } })).toEqual({
      ...good,
      runs: { "ehr-slow": "fail" },
    });
    for (const runs of [
      { "ehr-slow": 7 },
      { "../x": "fail" },
      { "ehr-slow": "../x" },
      [],
    ]) {
      expect(() => parseSite({ ...good, runs })).toThrow();
    }
  });

  test("refuses a flow that is not one of its files", () => {
    expect(() => parseSite({ ...good, flow: "app/Other.php" })).toThrow();
  });

  test("refuses one with a field missing or of the wrong kind", () => {
    for (const key of Object.keys(good)) {
      const copy = Object.fromEntries(
        Object.entries(good).filter(([name]) => name !== key),
      );
      expect(() => parseSite(copy), key).toThrow();
    }
    expect(() => parseSite({ ...good, beta: "no" })).toThrow();
    expect(() => parseSite({ ...good, files: [] })).toThrow();
  });
});

describe("colors", () => {
  test("each of the theme's colors has its class, in any case", () => {
    expect(classOfColor("#F97583")).toBe("k");
    expect(classOfColor("#f97583")).toBe("k");
    expect(classOfColor("#9ECBFF")).toBe("s");
    expect(classOfColor("#6A737D")).toBe("c");
    expect(classOfColor("#B392F0")).toBe("f");
    expect(classOfColor("#79B8FF")).toBe("n");
  });

  test("plain text, and a color it does not know, have no class", () => {
    expect(classOfColor("#E1E4E8")).toBe("");
    expect(classOfColor("#123456")).toBe("");
    expect(classOfColor(undefined)).toBe("");
  });
});

describe("a recorded run's trace", () => {
  test("is one line per beat, with the step and its values", () => {
    expect(
      parseTrace(
        '{"step":"press","data":{"patient":"Pat Example"}}\n{"step":"request","data":{}}\n',
      ),
    ).toEqual([
      { step: "press", data: { patient: "Pat Example" } },
      { step: "request", data: {} },
    ]);
  });

  test("keeps each row's short message, for the Logs tab", () => {
    expect(
      parseTrace(
        '{"step":"request","message":"The EHR answered.","data":{"result":"answered"}}',
      ),
    ).toEqual([
      {
        step: "request",
        message: "The EHR answered.",
        data: { result: "answered" },
      },
    ]);
    expect(() =>
      parseTrace('{"step":"press","message":7,"data":{}}'),
    ).toThrow();
  });

  test("takes only plain words as values", () => {
    expect(() => parseTrace('{"step":"press","data":{"n":1}}')).toThrow();
    expect(() => parseTrace('{"data":{}}')).toThrow();
    expect(() => parseTrace("not json")).toThrow();
  });
});
