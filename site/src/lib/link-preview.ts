// The link preview: what another app shows when someone pastes an address
// of this site into it. It is a title, a line of text, and one picture.
//
// The home page's picture shows the monitor with the robot at work: step
// 4 of the prior authorization scene, with its four chips.
// A job with a scene gets its own picture: the monitor with that job's
// scene at its best step, the job's name large, and my name small. Every
// other page uses the home page's picture.
//
// Each picture is a photo of a page at /link-preview, made by
// `pnpm run print` after the build. The monitor's screen on that page is
// itself a photo, taken first, of the real page at the step named here.

import { demo } from "./prior-auth-demo.ts";
import {
  JOB_ID as EBAY,
  script as ebay,
} from "../jobs/ebay-store-agent.script.ts";
import {
  JOB_ID as WAREHOUSE,
  script as warehouse,
} from "../jobs/data-warehouse-chat-bot.script.ts";

/** The size of every picture, in pixels. LinkedIn asks for at least this. */
export const SIZE = { width: 1200, height: 627 } as const;

/**
 * The heaviest a picture may be, in bytes. LinkedIn's help page on
 * sharing says "Max file size: 5 MB". I read that as 5,000,000 bytes,
 * the smaller of the two ways to read it.
 */
export const SIZE_LIMIT = 5_000_000;

/** A job whose scene is drawn, and the step its picture stops at. */
export interface Shot {
  job: string;
  /** The id of the step that shows the job best. */
  step: string;
  /** The job's steps, in order, as the player lists them. */
  steps: readonly { id: string; caption: string }[];
}

/**
 * The jobs with a scene. A job joins this list when its scene is drawn.
 * Until then its page uses the home page's picture.
 */
export const SHOTS: readonly Shot[] = [
  // The letter step: the letter on the desk, with the four fields filled.
  { job: "prior-authorization", step: "letter", steps: demo.steps },
  // The shelf step: the robot takes a box off the shelf.
  { job: EBAY, step: "shelf", steps: ebay.beats },
  // The answer step: the chat window shows the question, and the answer
  // with a tag for each source.
  { job: WAREHOUSE, step: "answer", steps: warehouse.beats },
];

/** One picture, and how it is made. */
export interface Picture {
  /** The job it shows. None: the home page's picture. */
  job?: string;
  /** Where the picture is served. */
  path: string;
  /** The page the picture is a photo of. */
  page: string;
  /** Where the photo of the screen is served, for that page to show. */
  screen: string;
  /** The real page the screen is a photo of. */
  from: string;
  /** The step the screen stops at, as the player numbers it from 1. */
  step?: { number: number; caption: string };
}

/** A step of a scene, as the player numbers it from 1, with its caption. */
function stepOf(shot: Shot): { number: number; caption: string } {
  const at = shot.steps.findIndex((one) => one.id === shot.step);
  if (at < 0) {
    throw new Error(`The scene for ${shot.job} has no step ${shot.step}.`);
  }
  return { number: at + 1, caption: shot.steps[at].caption };
}

// The home page's picture shows the robot with its four chips, the
// "pick" step of the home page's scene. My name is beside the monitor
// already, so the title card would say it twice. The home page at rest is
// only a title card, with no player bar, so the screen is photographed on
// the prior authorization page, which plays the same scene.
const HOME: Picture = {
  path: "/link-preview.png",
  page: "/link-preview",
  screen: "/link-preview/screen/home.png",
  from: "/job/prior-authorization",
  step: stepOf({ job: "prior-authorization", step: "pick", steps: demo.steps }),
};

function pictureOf(shot: Shot): Picture {
  return {
    job: shot.job,
    path: `/link-preview/${shot.job}.png`,
    page: `/link-preview/${shot.job}`,
    screen: `/link-preview/screen/${shot.job}.png`,
    from: `/job/${shot.job}`,
    step: stepOf(shot),
  };
}

/** The picture for a job's page, or the home page's when it has no scene. */
export function pictureFor(
  job?: string,
  shots: readonly Shot[] = SHOTS,
): Picture {
  const shot = shots.find((one) => one.job === job);
  return shot === undefined ? HOME : pictureOf(shot);
}

/** Every picture the print makes: the home page's first, then each job's. */
export function allPictures(shots: readonly Shot[] = SHOTS): Picture[] {
  return [HOME, ...shots.map(pictureOf)];
}

/** Whether a job's scene is drawn, so its page has a picture of its own. */
export const hasScene = (job: string, shots: readonly Shot[] = SHOTS) =>
  shots.some((one) => one.job === job);

const lowerFirst = (text: string) =>
  text.charAt(0).toLowerCase() + text.slice(1);

/** The facts the home page's picture shows. */
export interface HomeFacts {
  name: string;
  location: string;
  roles: readonly string[];
  terms: string;
  /** The site's name, with no "https://" in front. */
  host: string;
  /** The caption on the screen at the step the picture stops at. */
  caption: string;
}

/** The words that stand in for the home page's picture. */
export function homeAlt(facts: HomeFacts): string {
  return [
    `A monitor with the robot at work, at the step where ${lowerFirst(facts.caption)}`,
    `${facts.name}.`,
    `Roles: ${facts.roles.join(", ")}.`,
    facts.location,
    facts.terms,
    facts.host,
  ].join(" ");
}

/** The facts a job's picture shows. */
export interface JobFacts {
  title: string;
  /** The caption on the screen at the step the picture stops at. */
  caption: string;
  name: string;
  host: string;
}

/** The words that stand in for a job's picture. */
export function jobAlt(facts: JobFacts): string {
  return [
    `A monitor playing the ${facts.title} scene, at the step where ${lowerFirst(facts.caption)}`,
    `${facts.title}.`,
    `${facts.name}.`,
    facts.host,
  ].join(" ");
}

/**
 * A job page's description: its one line when it has one. Without one, a
 * job with a scene asks the reader to press play. A job with no scene
 * can't be played yet, so its words say the scene is being drawn.
 */
export function jobDescription(
  item: { title: string; text?: string },
  name: string,
  scene: boolean,
): string {
  if (item.text !== undefined) return item.text;
  return scene
    ? `${item.title}. Press play and watch it run.`
    : `${item.title}, one of the jobs ${name} builds. Its scene is being drawn.`;
}

// Every PNG file starts with these eight bytes.
const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** The width and height of a PNG file, read from its first block. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } {
  const refuse = new Error("That is not a PNG file.");
  // After the eight fixed bytes comes the size block: four bytes for its
  // length, the four letters IHDR, then the width and the height.
  if (bytes.length < 24) throw refuse;
  if (!PNG_START.every((byte, at) => bytes[at] === byte)) throw refuse;
  if (String.fromCharCode(...bytes.subarray(12, 16)) !== "IHDR") throw refuse;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** What is wrong with a picture before it is written. Nothing: an empty list. */
export function pictureProblems(path: string, bytes: Uint8Array): string[] {
  let size: { width: number; height: number };
  try {
    size = pngSize(bytes);
  } catch {
    return [`${path} is not a PNG file.`];
  }
  const problems: string[] = [];
  if (size.width !== SIZE.width || size.height !== SIZE.height) {
    problems.push(
      `${path} came out ${String(size.width)} by ${String(size.height)} pixels, not ${String(SIZE.width)} by ${String(SIZE.height)}.`,
    );
  }
  if (bytes.length > SIZE_LIMIT) {
    problems.push(
      `${path} is ${String(bytes.length)} bytes. LinkedIn takes ${String(SIZE_LIMIT)} at most.`,
    );
  }
  return problems;
}
