import { describe, expect, test } from "vitest";
import {
  keyframesFor,
  openingPose,
  poseAt,
  poseBetween,
  poseInFailure,
  transformOf,
  type Pose,
  type Scene,
} from "./stage";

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
      dot: { dx: 0, dy: 0, s: 1, sx: 1, r: 0, o: 0, d: 1 },
      sheet: { dx: 0, dy: 0, s: 1, sx: 1, r: 0, o: 0.25, d: 1 },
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
      d: 1,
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
    expect(transformOf({ dx: 0, dy: 0, s: 1, sx: 1, r: 0, o: 1, d: 1 })).toBe(
      "none",
    );
  });

  test("moves, turns, and scales, in that order", () => {
    expect(
      transformOf({ dx: 220, dy: -12, s: 0.8, sx: 1, r: 60, o: 1, d: 1 }),
    ).toBe("translate(220px, -12px) rotate(60deg) scale(0.8)");
  });

  test("stretches sideways alone, for a line that fills in", () => {
    expect(transformOf({ dx: 0, dy: 0, s: 1, sx: 0, r: 0, o: 1, d: 1 })).toBe(
      "scaleX(0)",
    );
  });
});

// A part that travels has weight: it runs a little past where it is
// going, and settles back. The owner, on 6 December 2026: the animation
// needs to be better. A jump, a settle, or reduced motion goes straight.
describe("the frames of a move", () => {
  const at = (change: Partial<Pose> = {}): Pose => ({
    dx: 0,
    dy: 0,
    s: 1,
    sx: 1,
    r: 0,
    o: 1,
    d: 1,
    ...change,
  });

  test("a part that travels runs past where it goes, and settles back", () => {
    const frames = keyframesFor(at(), at({ dx: 220 }), true);
    expect(frames.map((frame) => frame.offset)).toEqual([0, 0.78, 1]);
    expect(frames[1]?.pose.dx).toBeCloseTo(237.6);
    expect(frames[2]?.pose).toEqual(at({ dx: 220 }));
  });

  test("it runs past in the way it travels, left or up as well", () => {
    const left = keyframesFor(at({ dx: 190 }), at({ dx: 0 }), true);
    expect(left[1]?.pose.dx).toBeCloseTo(-15.2);
    const up = keyframesFor(at(), at({ dy: -90, dx: 260 }), true);
    expect(up[1]?.pose.dy).toBeCloseTo(-97.2);
    expect(up[1]?.pose.dx).toBeCloseTo(280.8);
  });

  test("on the way past, all but where it is already matches where it ends", () => {
    const frames = keyframesFor(
      at({ o: 0, s: 1 }),
      at({ dx: 220, o: 1, s: 0.8 }),
      true,
    );
    expect(frames[1]?.pose).toMatchObject({ o: 1, s: 0.8 });
  });

  test("it eases out on the way past, and in and out as it settles", () => {
    const frames = keyframesFor(at(), at({ dx: 220 }), true);
    expect(frames[0]?.easing).toBe("cubic-bezier(0.33, 0, 0.2, 1)");
    expect(frames[1]?.easing).toBe("cubic-bezier(0.45, 0, 0.55, 1)");
  });

  test.each([
    ["a part that does not travel", at({ o: 0 }), at({ o: 1 }), true],
    ["a short move", at(), at({ dx: 12 }), true],
    ["a jump or a settle", at(), at({ dx: 220 }), false],
  ])("%s goes straight there, in two frames", (_, from, to, settle) => {
    const frames = keyframesFor(from, to, settle);
    expect(frames.map((frame) => frame.offset)).toEqual([0, 1]);
    expect(frames[0]?.pose).toEqual(from);
    expect(frames[1]?.pose).toEqual(to);
  });
});

// A timeline under the scene can be dragged, like a video. Between two
// steps, every part sits part of the way from one to the other.
describe("where each part sits between two steps", () => {
  test("on a step, it sits where the step puts it", () => {
    expect(poseBetween(scene, 1)).toEqual(poseAt(scene, 1));
    expect(poseBetween(scene, 0)).toEqual(poseAt(scene, 0));
  });

  test("half way, it sits half way, in every value", () => {
    expect(poseBetween(scene, 0.5).dot).toEqual({
      dx: 50,
      dy: 0,
      s: 1,
      sx: 1,
      r: 0,
      o: 0.5,
      d: 1,
    });
  });

  test("a quarter of the way from the third step to the last", () => {
    expect(poseBetween(scene, 2.25).dot).toMatchObject({ dx: 100, o: 0.75 });
  });

  test("past the ends, it is held to the first or the last step", () => {
    expect(poseBetween(scene, -1)).toEqual(poseAt(scene, 0));
    expect(poseBetween(scene, 9)).toEqual(poseAt(scene, 3));
  });
});

// The scene opens wide, before the first Play. A scene may say how the
// parts sit then, and only then.
describe("how the scene opens", () => {
  test("with no opening of its own, it opens as the first step", () => {
    expect(openingPose(scene)).toEqual(poseAt(scene, 0));
  });

  test("an opening changes only what it names, on top of the first step", () => {
    const wide: Scene = { ...scene, opening: { sheet: { s: 0.5 } } };
    expect(openingPose(wide).sheet).toMatchObject({ s: 0.5, o: 0.25 });
    expect(openingPose(wide).dot).toEqual(poseAt(scene, 0).dot);
  });
});

// A run can fail. A scene names the step that goes wrong, and the beats
// that play there: what changes, and what the caption says. Then the run
// goes on from the next step, as if nothing had happened.
describe("a failing run", () => {
  const failing: Scene = {
    ...scene,
    parts: { ...scene.parts, alarm: { o: 0 } },
    failure: {
      at: "two",
      beats: [
        { caption: "It stops.", pose: { alarm: { o: 1 } } },
        {
          caption: "It is tried again.",
          pose: { alarm: { o: 0.5 }, sheet: { dx: 9 } },
        },
      ],
    },
  };

  test("each beat starts from the failing step, with every beat up to it", () => {
    const first = poseInFailure(failing, 0);
    expect(first.dot).toEqual(poseAt(failing, 1).dot);
    expect(first.alarm.o).toBe(1);
    const second = poseInFailure(failing, 1);
    expect(second.alarm.o).toBe(0.5);
    expect(second.sheet.dx).toBe(9);
    expect(second.dot).toEqual(poseAt(failing, 1).dot);
  });

  test("the next step goes on clean, with no trace of the beats", () => {
    expect(poseAt(failing, 2).alarm.o).toBe(0);
    expect(poseAt(failing, 2).sheet.dx).toBe(0);
  });

  test("a beat past the last one holds the last one", () => {
    expect(poseInFailure(failing, 9)).toEqual(poseInFailure(failing, 1));
  });

  test("a scene with no failing run has no beats", () => {
    expect(() => poseInFailure(scene, 0)).toThrow();
  });

  test("a failing run must name a step the scene has", () => {
    expect(() =>
      poseInFailure({ ...failing, failure: { at: "nine", beats: [] } }, 0),
    ).toThrow();
  });
});
