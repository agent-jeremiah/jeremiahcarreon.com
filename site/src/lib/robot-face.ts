// The robot as the face of the site: the sums behind its moves, and the
// icon in the browser tab. Extra 4 in direction/06. The moves are played
// by scripts/robot-eyes.ts and scripts/robot-moves.ts. The icon is served
// by pages/favicon.svg.ts.

interface Point {
  x: number;
  y: number;
}

/** How far the pointer has to be for the eyes to look all the way, in pixels. */
const FULL_LOOK = 240;

/**
 * Where the eyes move to, so they look at a point: toward it, as far as
 * their reach, and less when the point is close.
 */
export function gazeAt(eyes: Point, point: Point, reach: number): Point {
  const dx = point.x - eyes.x;
  const dy = point.y - eyes.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return { x: 0, y: 0 };
  const share = (Math.min(distance / FULL_LOOK, 1) * reach) / distance;
  return { x: dx * share, y: dy * share };
}

/**
 * How to move a straight arm so its hand lands on a point: a turn about
 * the shoulder, in degrees, and a stretch along the arm. The robot's arm
 * reaches like a telescope. The turn goes out to the side and up, never
 * across the body.
 */
export function armPose(
  shoulder: Point,
  hand: Point,
  target: Point,
): { turn: number; stretch: number } {
  const rest = Math.atan2(hand.y - shoulder.y, hand.x - shoulder.x);
  const goal = Math.atan2(target.y - shoulder.y, target.x - shoulder.x);
  let turn = ((goal - rest) * 180) / Math.PI;
  while (turn > 0) turn -= 360;
  if (turn <= -360) turn += 360;
  if (Math.abs(turn) < 1e-9 || Math.abs(turn + 360) < 1e-9) turn = 0;
  const stretch =
    Math.hypot(target.x - shoulder.x, target.y - shoulder.y) /
    Math.hypot(hand.x - shoulder.x, hand.y - shoulder.y);
  return { turn, stretch };
}

/** A move for the robot: its length, and the keyframes of each part it moves. */
export interface RobotMove {
  duration: number;
  parts: Record<string, Keyframe[]>;
}

// The robot's free arm, as RobotBody.astro draws it, about its own
// anchor: the shoulder, and the hand. And the two ends of the brow, on
// the top edge of its visor.
const SHOULDER = { x: 92, y: 380 };
const HAND = { x: 110, y: 440 };
const BROW_RIGHT = { x: 84, y: 287 };
const BROW_LEFT = { x: 34, y: 287 };

/** The arm's slant at rest, so a stretch runs along it. */
const SLANT =
  (Math.atan2(HAND.x - SHOULDER.x, HAND.y - SHOULDER.y) * 180) / Math.PI;

/** The arm turned about the shoulder and stretched along itself. */
function arm(pose: { turn: number; stretch: number }): string {
  const turn = pose.turn.toFixed(2);
  const slant = SLANT.toFixed(2);
  const stretch = pose.stretch.toFixed(3);
  return `rotate(${turn}deg) rotate(-${slant}deg) scale(1, ${stretch}) rotate(${slant}deg)`;
}

const REST_ARM = arm({ turn: 0, stretch: 1 });
const UP_RIGHT = arm(armPose(SHOULDER, HAND, BROW_RIGHT));
const UP_LEFT = arm(armPose(SHOULDER, HAND, BROW_LEFT));
const EASE = "cubic-bezier(0.65, 0, 0.35, 1)";

/** A small nod: the head dips, comes up a touch past, and settles. */
export const NOD = {
  duration: 700,
  parts: {
    head: [
      { transform: "translate(0px, 0px)", offset: 0, easing: EASE },
      { transform: "translate(0px, 12px)", offset: 0.38, easing: EASE },
      { transform: "translate(0px, -3px)", offset: 0.72, easing: EASE },
      { transform: "translate(0px, 0px)", offset: 1 },
    ],
  },
} satisfies RobotMove;

/**
 * The brow wipe: the free arm swings out and up to the brow, sweeps
 * across it, and drops back. The head tips away from the hand, and a drop
 * of sweat flicks off the far side of the brow, on an arc, and fades.
 */
export const WIPE = {
  duration: 1300,
  parts: {
    head: [
      { transform: "rotate(0deg)", offset: 0, easing: EASE },
      { transform: "rotate(-4deg)", offset: 0.25, easing: EASE },
      { transform: "rotate(-4deg)", offset: 0.62, easing: EASE },
      { transform: "rotate(0deg)", offset: 1 },
    ],
    arm: [
      { transform: REST_ARM, offset: 0, easing: EASE },
      { transform: UP_RIGHT, offset: 0.25, easing: EASE },
      { transform: UP_LEFT, offset: 0.5, easing: EASE },
      { transform: UP_LEFT, offset: 0.6, easing: EASE },
      { transform: REST_ARM, offset: 1 },
    ],
    drop: [
      { transform: "translate(0px, 0px)", opacity: "0", offset: 0 },
      { transform: "translate(0px, 0px)", opacity: "0", offset: 0.4 },
      {
        transform: "translate(0px, 0px)",
        opacity: "1",
        offset: 0.46,
        easing: "cubic-bezier(0.25, 1, 0.5, 1)",
      },
      {
        transform: "translate(-36px, -24px)",
        opacity: "1",
        offset: 0.7,
        easing: "cubic-bezier(0.5, 0, 0.75, 0)",
      },
      { transform: "translate(-62px, 44px)", opacity: "0", offset: 1 },
    ],
  },
} satisfies RobotMove;

/** The old icon: a small label with my initials, J and C. */
const LABEL_ICON = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">',
  "  <!-- A small label: a heavy black rule around the initials J and C. -->",
  '  <rect width="32" height="32" fill="#0b0b0c"/>',
  '  <rect x="3" y="3" width="26" height="26" fill="#ffffff"/>',
  "  <!-- J -->",
  '  <rect x="11" y="7" width="4" height="18" fill="#0b0b0c"/>',
  '  <rect x="6" y="21" width="9" height="4" fill="#0b0b0c"/>',
  '  <rect x="6" y="17" width="4" height="8" fill="#0b0b0c"/>',
  "  <!-- C -->",
  '  <rect x="18" y="7" width="4" height="18" fill="#0b0b0c"/>',
  '  <rect x="18" y="7" width="8" height="4" fill="#0b0b0c"/>',
  '  <rect x="18" y="21" width="8" height="4" fill="#0b0b0c"/>',
  "</svg>",
  "",
].join("\n");

/** The robot's head: its antenna, its yellow head, its visor, and its eyes. */
const HEAD_ICON = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">',
  "  <!-- The site's robot: its head, in the kit's colors. -->",
  '  <rect x="15" y="4" width="2" height="6" fill="#AEB6CC"/>',
  '  <circle cx="16" cy="4" r="3" fill="#FF6B4A"/>',
  '  <rect x="1" y="9" width="30" height="22" rx="8" fill="#FFC83D"/>',
  '  <rect x="4.5" y="14" width="23" height="12" rx="5.5" fill="#0B1020"/>',
  '  <circle cx="11" cy="20" r="3.4" fill="#FFFFFF"/>',
  '  <circle cx="21" cy="20" r="3.4" fill="#FFFFFF"/>',
  "</svg>",
  "",
].join("\n");

/** The icon in the browser tab: the robot's head, or, with its switch off, the old label. */
export const faviconSvg = (robot: boolean): string =>
  robot ? HEAD_ICON : LABEL_ICON;
