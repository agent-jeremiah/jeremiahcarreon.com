import { describe, expect, test } from "vitest";
import {
  keyframesFor,
  openingPose,
  poseAt,
  poseBetween,
  arc,
  durationOf,
  HOLD,
  poseInTrouble,
  shot,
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

// From the second pass, 6 December 2026. A step is a run of frames: each
// frame moves some parts together, for its own length of time. So a
// beat can wind up, move, react, and settle.
describe("a step as frames", () => {
  const framed: Scene = {
    ...scene,
    steps: [
      { id: "one", station: "a", pose: {} },
      {
        id: "two",
        station: "b",
        pose: { dot: { o: 1 } },
        frames: [
          { pose: { dot: { dx: 50 } }, duration: 300 },
          { pose: { dot: { dx: 80 }, sheet: { o: 1 } }, duration: 900 },
          { pose: { dot: { dy: 10 } } },
        ],
      },
    ],
  };

  test("lands where its pose, then each frame in order, puts each part", () => {
    expect(poseAt(framed, 1).dot).toMatchObject({ o: 1, dx: 80, dy: 10 });
    expect(poseAt(framed, 1).sheet.o).toBe(1);
  });

  test("takes as long as its frames, 600 milliseconds for a frame with no length", () => {
    expect(durationOf(framed.steps[1]?.frames ?? [])).toBe(1800);
    expect(durationOf([])).toBe(0);
  });

  test("holds for 900 milliseconds at most after a beat", () => {
    expect(HOLD).toBeGreaterThan(0);
    expect(HOLD).toBeLessThanOrEqual(900);
  });

  test("before the first step, each part sits where the scene starts it", () => {
    expect(poseAt(framed, -1).dot.o).toBe(0);
  });
});

describe("a move on an arc", () => {
  const frames = arc("job", { dx: 0, dy: 100 }, { dx: 300, dy: 60 }, 80, 900);

  test("lifts as it crosses, then drops onto where it is going", () => {
    expect(frames).toHaveLength(2);
    const top = frames[0]?.pose.job;
    expect(top?.dx).toBe(150);
    expect(top?.dy).toBe(60 - 80);
    expect(frames[1]?.pose.job).toEqual({ dx: 300, dy: 60 });
  });

  test("takes the time it is given, split between the rise and the drop", () => {
    expect(durationOf(frames)).toBe(900);
    expect(frames[0]?.ease).toBe("out");
    expect(frames[1]?.ease).toBe("in");
  });

  test("carries other changes along with the drop", () => {
    const more = arc("job", { dx: 0, dy: 0 }, { dx: 10, dy: 0 }, 20, 600, {
      lid: { o: 0 },
    });
    expect(more[1]?.pose.lid).toEqual({ o: 0 });
  });
});

// A run can go wrong in more than one way. Each trouble starts at a step,
// plays its own beats in place of the normal ones, and then either goes
// on from a later step or stops.
describe("a trouble", () => {
  const troubled: Scene = {
    ...scene,
    parts: { ...scene.parts, alarm: { o: 0 } },
    troubles: [
      {
        id: "down",
        label: "It is down",
        from: "two",
        goOn: "three",
        beats: [
          {
            caption: "It stops.",
            pose: { alarm: { o: 1 } },
            tape: ["Stopped."],
          },
          {
            caption: "It is tried again.",
            frames: [{ pose: { alarm: { o: 0 }, dot: { o: 1, dx: 100 } } }],
          },
        ],
      },
    ],
  };

  test("starts from where the run is before its first step", () => {
    const first = poseInTrouble(troubled, "down", 0);
    expect(first.dot).toEqual(poseAt(troubled, 0).dot);
    expect(first.alarm.o).toBe(1);
  });

  test("adds each beat in order, frames and all", () => {
    const second = poseInTrouble(troubled, "down", 1);
    expect(second.alarm.o).toBe(0);
    expect(second.dot).toMatchObject({ o: 1, dx: 100 });
  });

  test("a beat past the last holds the last", () => {
    expect(poseInTrouble(troubled, "down", 9)).toEqual(
      poseInTrouble(troubled, "down", 1),
    );
  });

  test("one the scene does not have, or that starts at no step, is a mistake", () => {
    expect(() => poseInTrouble(troubled, "nope", 0)).toThrow();
    expect(() =>
      poseInTrouble(
        {
          ...troubled,
          troubles: [{ id: "x", label: "X", from: "nine", beats: [] }],
        },
        "x",
        0,
      ),
    ).toThrow();
  });
});

// The camera shoots a box of the drawing: a point in the middle, and a
// width and a height to keep whole. The box is fitted inside what each
// screen shows, so the same shot works on a wide screen and a tall phone,
// and nothing in the box is cut off.
describe("a shot", () => {
  const view = { x: 800, y: 380 };
  const wide = { width: 1600, height: 760 };
  const phone = { width: 784, height: 760 };

  test("is fitted by whichever side runs out first", () => {
    const box = { x: 800, y: 380, width: 600, height: 440 };
    expect(shot(box, wide, view).s).toBeCloseTo(760 / 440);
    expect(shot(box, phone, view).s).toBeCloseTo(784 / 600);
  });

  test("puts the middle of the box in the middle of the screen", () => {
    const one = shot({ x: 300, y: 420, width: 500, height: 300 }, wide, view);
    expect(one.s * 300 + one.dx).toBeCloseTo(view.x);
    expect(one.s * 420 + one.dy).toBeCloseTo(view.y);
  });

  test("keeps the whole box on screen", () => {
    for (const shown of [wide, phone]) {
      const box = { x: 1000, y: 400, width: 700, height: 400 };
      const one = shot(box, shown, view);
      expect(box.width * one.s).toBeLessThanOrEqual(shown.width + 0.001);
      expect(box.height * one.s).toBeLessThanOrEqual(shown.height + 0.001);
    }
  });

  test("the whole drawing, shot from its middle, is no move at all", () => {
    expect(shot({ ...view, ...wide }, wide, view)).toEqual({
      dx: 0,
      dy: 0,
      s: 1,
    });
  });
});
