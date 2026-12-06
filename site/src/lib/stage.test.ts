import { describe, expect, test } from "vitest";
import { poseAt, transformOf, type Scene } from "./stage";

// The stage plays a job as a scene. A scene is data: its parts, where
// each part sits before the first step, and what changes at each step.
// One engine plays any scene, so a new job needs data and drawings, and
// no new player code.

const scene: Scene = {
  stations: [
    { id: "a", label: "A" },
    { id: "b", label: "B" },
  ],
  parts: {
    dot: { o: 0 },
    sheet: { o: 0.25, s: 1 },
  },
  steps: [
    { id: "one", station: "a", pose: {} },
    { id: "two", station: "b", pose: { dot: { o: 1, dx: 100 } } },
    { id: "three", station: "b", pose: { sheet: { o: 1 } } },
    { id: "four", station: "a", pose: { dot: { o: 0 } } },
  ],
  sends: {},
};

describe("where each part sits at a step", () => {
  test("before any change, each part sits where the scene starts it", () => {
    expect(poseAt(scene, 0)).toEqual({
      dot: { dx: 0, dy: 0, s: 1, sx: 1, r: 0, o: 0 },
      sheet: { dx: 0, dy: 0, s: 1, sx: 1, r: 0, o: 0.25 },
    });
  });

  test("a step's change stays for the steps after it", () => {
    expect(poseAt(scene, 1).dot).toMatchObject({ o: 1, dx: 100 });
    expect(poseAt(scene, 2).dot).toMatchObject({ o: 1, dx: 100 });
    expect(poseAt(scene, 2).sheet).toMatchObject({ o: 1 });
  });

  test("a later change overrides only what it names", () => {
    expect(poseAt(scene, 3).dot).toEqual({
      dx: 100,
      dy: 0,
      s: 1,
      sx: 1,
      r: 0,
      o: 0,
    });
  });

  test("a step out of range is held to the first or the last", () => {
    expect(poseAt(scene, -3)).toEqual(poseAt(scene, 0));
    expect(poseAt(scene, 99)).toEqual(poseAt(scene, 3));
  });

  test("the same step always gives the same pose, however it was reached", () => {
    const once = poseAt(scene, 2);
    poseAt(scene, 3);
    expect(poseAt(scene, 2)).toEqual(once);
  });
});

describe("a pose as a CSS transform", () => {
  test("a part at rest has no transform", () => {
    expect(transformOf({ dx: 0, dy: 0, s: 1, sx: 1, r: 0, o: 1 })).toBe("none");
  });

  test("moves, turns, and scales, in that order", () => {
    expect(transformOf({ dx: 220, dy: -12, s: 0.8, sx: 1, r: 60, o: 1 })).toBe(
      "translate(220px, -12px) rotate(60deg) scale(0.8)",
    );
  });

  test("stretches sideways alone, for a line that fills in", () => {
    expect(transformOf({ dx: 0, dy: 0, s: 1, sx: 0, r: 0, o: 1 })).toBe(
      "scaleX(0)",
    );
  });
});
