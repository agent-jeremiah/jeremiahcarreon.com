import { describe, expect, test } from "vitest";
import { isOn } from "../switches";
import { armPose, faviconSvg, gazeAt, NOD, WIPE } from "./robot-face";

describe("where the robot's eyes look", () => {
  const eyes = { x: 100, y: 100 };

  test("a point far to the left moves them all the way left, and no further", () => {
    const look = gazeAt(eyes, { x: -900, y: 100 }, 3);
    expect(look.x).toBeCloseTo(-3);
    expect(look.y).toBeCloseTo(0);
  });

  test("a point far below and to the right moves them that way, on a slant", () => {
    const look = gazeAt(eyes, { x: 1100, y: 1100 }, 3);
    expect(look.x).toBeCloseTo(3 / Math.SQRT2);
    expect(look.y).toBeCloseTo(3 / Math.SQRT2);
  });

  test("a point close by moves them only a little", () => {
    const near = gazeAt(eyes, { x: 120, y: 100 }, 3);
    const far = gazeAt(eyes, { x: 400, y: 100 }, 3);
    expect(near.x).toBeGreaterThan(0);
    expect(near.x).toBeLessThan(far.x);
  });

  test("they never go past their reach, wherever the point is", () => {
    for (const point of [
      { x: 0, y: 0 },
      { x: 5000, y: -5000 },
      { x: 101, y: 99 },
      { x: 100, y: 3000 },
    ]) {
      const look = gazeAt(eyes, point, 4);
      expect(Math.hypot(look.x, look.y)).toBeLessThanOrEqual(4 + 1e-9);
    }
  });

  test("a point right on them leaves them in the middle", () => {
    expect(gazeAt(eyes, eyes, 3)).toEqual({ x: 0, y: 0 });
  });
});

describe("the arm that wipes the brow", () => {
  // The robot's free arm, as RobotBody.astro draws it: from the shoulder,
  // down and a little out.
  const shoulder = { x: 992, y: 380 };
  const hand = { x: 1010, y: 440 };

  /** Where the hand lands, after a turn about the shoulder and a stretch along the arm. */
  const land = (pose: { turn: number; stretch: number }) => {
    const angle = (pose.turn * Math.PI) / 180;
    const dx = (hand.x - shoulder.x) * pose.stretch;
    const dy = (hand.y - shoulder.y) * pose.stretch;
    return {
      x: shoulder.x + dx * Math.cos(angle) - dy * Math.sin(angle),
      y: shoulder.y + dx * Math.sin(angle) + dy * Math.cos(angle),
    };
  };

  test("the hand lands on the point it is sent to", () => {
    for (const target of [
      { x: 984, y: 286 },
      { x: 934, y: 286 },
    ]) {
      const end = land(armPose(shoulder, hand, target));
      expect(end.x).toBeCloseTo(target.x, 6);
      expect(end.y).toBeCloseTo(target.y, 6);
    }
  });

  test("it lifts out to the side and up, not across the body", () => {
    // A turn the other way would sweep the arm through the robot's body.
    const pose = armPose(shoulder, hand, { x: 984, y: 286 });
    expect(pose.turn).toBeLessThan(0);
    expect(pose.turn).toBeGreaterThan(-200);
  });

  test("sent to where it rests, it does not move", () => {
    const pose = armPose(shoulder, hand, hand);
    expect(pose.turn).toBeCloseTo(0);
    expect(pose.stretch).toBeCloseTo(1);
  });
});

describe("the nod and the wipe", () => {
  // A part that is unseen at both ends, like the drop of sweat, may end
  // somewhere else. It is put back unseen.
  test("each is short, and every part comes back to where it started, or ends unseen", () => {
    for (const move of [NOD, WIPE]) {
      expect(move.duration).toBeGreaterThanOrEqual(300);
      expect(move.duration).toBeLessThanOrEqual(1500);
      const pose = (frame: Keyframe | undefined) => ({
        transform: frame?.transform,
        opacity: frame?.opacity,
      });
      for (const frames of Object.values(move.parts)) {
        expect(frames.length).toBeGreaterThan(2);
        const first = pose(frames.at(0));
        const last = pose(frames.at(-1));
        if (first.opacity === "0" && last.opacity === "0") continue;
        expect(first).toEqual(last);
      }
    }
  });
});

describe("the icon in the browser tab", () => {
  test("with the switch on, it is the robot's head, in the kit's colors", () => {
    const svg = faviconSvg(true);
    expect(svg).toContain('fill="#FFC83D"');
    expect(svg).toContain('fill="#0B1020"');
    expect(svg).toContain('fill="#FF6B4A"');
    expect(svg).toContain('viewBox="0 0 32 32"');
  });

  test("with the switch off, it is the old label with my initials", () => {
    const svg = faviconSvg(false);
    expect(svg).toContain("#0b0b0c");
    expect(svg).not.toContain("#FFC83D");
  });

  test("either way, it stays small, and holds nothing that runs or loads", () => {
    for (const on of [true, false]) {
      const svg = faviconSvg(on);
      expect(Buffer.byteLength(svg)).toBeLessThan(1024);
      expect(svg).not.toMatch(/<script|<a[\s>]|href=|<image|<foreignObject/i);
      expect(svg.startsWith("<svg ")).toBe(true);
    }
  });

  test("the robot's face is switched on", () => {
    expect(isOn("robotFace")).toBe(true);
  });
});
