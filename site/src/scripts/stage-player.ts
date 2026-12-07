// The stage's player, second pass. It plays any job's scene: the same
// buttons, the same keys, and the same motion, from the scene's data. A
// job's own script hands it the scene, the steps, and the job's extras.
//
// A step is a run of frames. The player turns them into one keyframe
// track per part, so each part winds up, moves, reacts, and settles. The
// camera's pose is a shot, a box of the drawing to keep whole, fitted to
// the screen it is on. A trouble plays its beats in place of the normal
// steps, then goes on or stops. The ledger tape prints a line per beat and
// never changes one. At the end, the camera pulls back and the end card
// shows.
//
// Every part moves through the browser's animation interface, and holds
// where it ends. So nothing writes a style into the page, and the policy
// that allows styles only from this site's files still holds. With
// reduced motion, every move takes no time, and the beats still step on.

import {
  durationOf,
  HOLD,
  keyframesFor,
  openingPose,
  poseAt,
  poseBetween,
  poseInTrouble,
  shot,
  transformOf,
  type Change,
  type Frame,
  type MoveFrame,
  type Pose,
  type Scene,
  type Trouble,
} from "../lib/stage";
import { nod, stopMoves, wipeBrow } from "./robot-moves";

export interface StageStep {
  id: string;
  title: string;
  caption: string;
}

export interface StageHooks {
  /** A new run, from a step, with the note in the box. Returns the step to start on. */
  rerun?: (from: string, note: string) => string;
  /** What the tape prints for each way out. */
  sendTape?: Record<string, string>;
  /** What the caption says once the run is done. */
  end?: string;
  /**
   * How many steps of the normal run play before a trouble's first beat.
   * Left out, a trouble plays the whole run from the first step.
   */
  troubleLead?: number;
  /**
   * Where the camera pulls back to when a trouble stops the run, so all it
   * touched is in frame. Left out, the last close shot holds.
   */
  stopShot?: (trouble: string) => Change | undefined;
  /**
   * Whether a run opens straight on the first shot it plays, as on a
   * phone, where the shot before it can show the whole cast too small to
   * read. Left out, the run starts from the shot before its first step.
   */
  closeFirst?: () => boolean;
}

/** A short look at one trouble takes about this long, whatever its beats. */
const PREVIEW = 5000;
/** A short look plays no faster than this. */
const FASTEST = 2.5;

/** How long it takes to settle after a jump. */
const SETTLE = 350;
/** How far a swipe has to go sideways, in pixels. */
const SWIPE = 50;
/** A press that moves further than this is a drag, not a click. */
const DRAG = 6;
/** The part that is the camera. */
const CAMERA = "camera";
/** Below this shape, the screen is a tall one, like a phone. */
const TALL = 1.4;

const EASES: Record<NonNullable<Frame["ease"]>, string> = {
  inOut: "cubic-bezier(0.65, 0, 0.35, 1)",
  in: "cubic-bezier(0.5, 0, 0.75, 0)",
  out: "cubic-bezier(0.25, 1, 0.5, 1)",
  linear: "linear",
};

function find<T extends Element>(
  root: ParentNode,
  selector: string,
  kind: abstract new () => T,
): T | undefined {
  const found = root.querySelector(selector);
  return found instanceof kind ? found : undefined;
}

/** A point given from a corner of the screen: "tl:24,12" or "tr:-260,18,1.4". */
function parseAt(spec: string) {
  const [corner = "tl", rest = "0,0"] = spec.split(":");
  const [x = 0, y = 0, s = 1] = rest.split(",").map(Number);
  return { corner, x, y, s };
}

/** What a page may do with a stage once it has started. */
export interface StageHandle {
  /**
   * Moves the camera to a shot, over a time, from where it is now. The
   * run does not start, and Play goes on from that shot.
   */
  shoot: (camera: Partial<Pose>, duration: number) => void;
  /**
   * Plays one trouble as a short look: from the page's lead step, its
   * beats, and then it stops, not ended, so Play runs the whole workflow.
   * Calls done once it ends: with true if it stopped on its own, or false
   * if a jump or a new run cut it short.
   */
  preview: (
    trouble: string,
    done: (natural: boolean) => void,
    /** About how long it takes, in milliseconds. */
    ms?: number,
  ) => void;
  /**
   * Stops a run or a short look at once, and puts the stage back at its
   * first step, not started. The camera stays where it is. A short look
   * cut short hears false.
   */
  stop: () => void;
}

export function startStage(
  root: HTMLElement,
  scene: Scene,
  steps: StageStep[],
  hooks: StageHooks = {},
): StageHandle {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const last = steps.length - 1;
  const parts = new Map<string, Element>();
  for (const part of root.querySelectorAll("[data-part]")) {
    parts.set(part.getAttribute("data-part") ?? "", part);
  }
  const stations = [...root.querySelectorAll("[data-station]")];
  const dots = [...root.querySelectorAll<HTMLButtonElement>("[data-dot]")];
  const reveals = [...root.querySelectorAll<HTMLElement>("[data-from-step]")];
  const ways = [...root.querySelectorAll("[data-send]")];
  const wayButtons = [
    ...root.querySelectorAll<HTMLButtonElement>("[data-send-button]"),
  ];
  const caption = find(root, "[data-caption]", HTMLElement);
  const label = find(root, "[data-step-label]", HTMLElement);
  const status = find(root, "[data-status]", HTMLElement);
  const play = find(root, '[data-action="play"]', HTMLButtonElement);
  const opener = find(root, '[data-action="start"]', HTMLButtonElement);
  const back = find(root, '[data-action="back"]', HTMLButtonElement);
  const next = find(root, '[data-action="next"]', HTMLButtonElement);
  const timeline = find(root, "[data-timeline]", HTMLInputElement);
  const sceneBox = find(root, "[data-scene]", HTMLElement);
  const svg = find(root, "[data-shots]", SVGSVGElement);
  const endCard = find(root, "[data-end-card]", HTMLElement);
  const tape = find(root, "[data-tape]", HTMLElement);
  const tapeLines = find(root, "[data-tape-lines]", HTMLElement);
  const tapeButton = find(root, '[data-action="tape"]', HTMLButtonElement);
  const letter = find(root, "[data-letter-card]", HTMLElement);
  const read = find(root, '[data-action="read"]', HTMLButtonElement);
  const tray = find(root, "[data-tray]", HTMLElement);
  const change = find(root, "[data-change]", HTMLElement);
  const waysBox = find(root, "[data-ways]", HTMLElement);
  const note = find(root, "[data-note-input]", HTMLInputElement);
  const from = find(root, "[data-from]", HTMLSelectElement);
  const breakButton = find(
    root,
    '.player-bar [data-action="break"], [data-player-bar] [data-action="break"]',
    HTMLButtonElement,
  );
  const changeButton = find(root, '[data-action="change"]', HTMLButtonElement);

  // The drawing's box, and what the screen shows of it at scale 1.
  const box = svg?.viewBox.baseVal;
  const view = {
    x: (box?.x ?? 0) + (box?.width ?? 0) / 2,
    y: (box?.y ?? 0) + (box?.height ?? 0) / 2,
  };
  let shown = { width: box?.width ?? 1, height: box?.height ?? 1 };
  const measure = () => {
    const rect = sceneBox?.getBoundingClientRect();
    if (box === undefined || rect === undefined || rect.width === 0) return;
    const k = Math.max(rect.width / box.width, rect.height / box.height);
    shown = { width: rect.width / k, height: rect.height / k };
  };

  // Where each station's drawing stands, in the drawing's own units, read
  // from the page. The camera group is left out, so a shot does not move it.
  const where = new Map<string, { left: number; right: number }>();
  const placeStations = () => {
    const camera = parts.get(CAMERA);
    if (!(camera instanceof SVGGraphicsElement)) return;
    const back = camera.getCTM()?.inverse();
    if (back === undefined) return;
    for (const station of stations) {
      const id = station.getAttribute("data-station") ?? "";
      const drawing = station.querySelector("[data-object]") ?? station;
      if (!(drawing instanceof SVGGraphicsElement)) continue;
      const own = drawing.getCTM();
      if (own === null) continue;
      const m = back.multiply(own);
      const b = drawing.getBBox();
      const xs = [b.x, b.x + b.width].flatMap((x) =>
        [b.y, b.y + b.height].map((y) => m.a * x + m.c * y + m.e),
      );
      where.set(id, { left: Math.min(...xs), right: Math.max(...xs) });
    }
  };

  /**
   * Beside an open panel the scene is narrower than it is tall, so a shot
   * shows only its own width. A phone keeps its own framing, which keeps
   * its words big enough to read. So the camera
   * keeps the shot and widens it as far as it must to hold the stations at
   * work whole.
   */
  const fitToWork = (pose: Pose): Pose => {
    if (!root.classList.contains("paneled")) return pose;
    if (shown.width / shown.height >= TALL) return pose;
    let left = Infinity;
    let right = -Infinity;
    let count = 0;
    for (const station of stations) {
      if (!station.classList.contains("working")) continue;
      const one = where.get(station.getAttribute("data-station") ?? "");
      if (one === undefined) continue;
      left = Math.min(left, one.left);
      right = Math.max(right, one.right);
      count += 1;
    }
    if (count === 0) return pose;
    // The shot as it was meant, widened only as far as it must be to hold
    // every working station whole, with a little room.
    const margin = 40;
    const from = Math.min(pose.dx - pose.s / 2, left - margin);
    const to = Math.max(pose.dx + pose.s / 2, right + margin);
    let dx = (from + to) / 2;
    const s = to - from;
    // A lone station at work sits well inside the middle half of the shot.
    // If the shot leaves it outside, the camera moves only as far as it
    // must to bring it within the middle two fifths.
    if (count === 1) {
      const middle = (left + right) / 2;
      if (middle < dx - s / 5) dx = middle + s / 5;
      if (middle > dx + s / 5) dx = middle - s / 5;
    }
    return { ...pose, dx, s };
  };

  /** A pose as a keyframe. The camera's pose is a shot, fitted to the screen. */
  const frameOf = (name: string, pose: Pose): Keyframe => {
    if (name === CAMERA) {
      const fitted = fitToWork(pose);
      const move = shot(
        { x: fitted.dx, y: fitted.dy, width: fitted.s, height: fitted.sx },
        shown,
        view,
      );
      return {
        transform: `translate(${String(move.dx)}px, ${String(move.dy)}px) scale(${String(move.s)})`,
      };
    }
    return {
      transform: transformOf(pose),
      opacity: String(pose.o),
      strokeDashoffset: String(1 - pose.d),
    };
  };

  const shownPoses: Record<string, Pose> = openingPose(scene);
  const moving = new Map<string, Animation>();
  let at = 0;
  let playing = false;
  let started = false;
  let timer: number | undefined;
  let dueAt = 0;
  let left = 0;
  // A run that has a trouble in it, and the beat on screen. Not in one, -1.
  let trouble: Trouble | undefined;
  let beat = -1;

  const animate = (name: string, frames: Keyframe[], duration: number) => {
    const part = parts.get(name);
    if (part === undefined) return;
    moving.get(name)?.cancel();
    moving.set(
      name,
      part.animate(frames, { duration: reduce ? 0 : duration, fill: "both" }),
    );
  };

  /** Moves every part to a pose, straight there. */
  const place = (target: Record<string, Pose>, how: "settle" | "now") => {
    for (const [name, to] of Object.entries(target)) {
      const was = shownPoses[name] ?? to;
      const keys: MoveFrame[] = keyframesFor(was, to, false);
      animate(
        name,
        keys.map((one) => ({
          ...frameOf(name, one.pose),
          offset: one.offset,
          easing: one.easing,
        })),
        how === "settle" ? SETTLE : 0,
      );
      shownPoses[name] = to;
    }
  };

  /** Plays a run of frames, from where each part is now. Returns its length. */
  const playFrames = (given: Frame[]): number => {
    // A short look plays its frames faster, all in step.
    const frames = given.map((one) => ({
      ...one,
      duration: (one.duration ?? 600) * pace,
    }));
    const total = durationOf(frames);
    const names = new Set(frames.flatMap((one) => Object.keys(one.pose)));
    for (const name of names) {
      if (!Object.hasOwn(shownPoses, name)) continue;
      let now = shownPoses[name];
      const first = frames[0]?.ease ?? "inOut";
      const keys: Keyframe[] = [
        { ...frameOf(name, now), offset: 0, easing: EASES[first] },
      ];
      let time = 0;
      frames.forEach((frame, index) => {
        time += frame.duration;
        now = { ...now, ...frame.pose[name] };
        const ease = frames[index + 1]?.ease ?? "inOut";
        keys.push({
          ...frameOf(name, now),
          offset: total === 0 ? 1 : time / total,
          easing: EASES[ease],
        });
      });
      animate(name, keys, total);
      shownPoses[name] = now;
    }
    return total;
  };

  /** A step or a beat, as frames: its pose at once, then its frames. */
  const framesOf = (moves: {
    pose?: Record<string, Partial<Pose>>;
    frames?: Frame[];
  }): Frame[] => [
    ...(moves.pose === undefined ? [] : [{ pose: moves.pose, duration: 0 }]),
    ...(moves.frames ?? []),
  ];

  // The beacon and the devices sit at the screen's corners. The bolts run
  // between them. Their places change with the screen's shape.
  const layout = () => {
    measure();
    if (where.size === 0) placeStations();
    const tall = shown.width / shown.height < TALL;
    const edge = {
      left: view.x - shown.width / 2,
      top: view.y - shown.height / 2,
      right: view.x + shown.width / 2,
    };
    const point = (spec: string, dx = 0, dy = 0) => {
      const one = parseAt(spec);
      const x = one.corner === "tr" ? edge.right + one.x : edge.left + one.x;
      return { x: x + dx * one.s, y: edge.top + one.y + dy * one.s, s: one.s };
    };
    for (const pinned of root.querySelectorAll<SVGGElement>("[data-at]")) {
      const spec =
        (tall ? pinned.dataset.atTall : undefined) ?? pinned.dataset.at ?? "";
      const where = point(spec);
      pinned.animate(
        [
          {
            transform: `translate(${String(where.x)}px, ${String(where.y)}px) scale(${String(where.s)})`,
          },
        ],
        { duration: 0, fill: "forwards" },
      );
    }
    for (const bolt of root.querySelectorAll<SVGPathElement>("[data-bolt]")) {
      const spec =
        (tall ? bolt.dataset.boltTall : undefined) ?? bolt.dataset.bolt ?? "";
      const [start = "tl:0,0", end = "tl:0,0"] = spec.split(">");
      const a = point(start);
      // The bolt lands on the device's middle.
      const b = point(end, 115, 65);
      const steps = 6;
      const path = Array.from({ length: steps + 1 }, (_, index) => {
        const share = index / steps;
        const wobble =
          index === 0 || index === steps ? 0 : index % 2 ? 14 : -14;
        const x = a.x + (b.x - a.x) * share;
        const y = a.y + (b.y - a.y) * share + wobble;
        return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
      }).join(" ");
      bolt.setAttribute("d", path);
    }
    // The camera keeps its shot on the new shape.
    if (Object.hasOwn(shownPoses, CAMERA) && parts.has(CAMERA)) {
      animate(CAMERA, [frameOf(CAMERA, shownPoses[CAMERA])], 0);
    }
  };

  const labelPlay = () => {
    if (play === undefined) return;
    const ended = root.classList.contains("ended");
    play.textContent = playing ? "Pause" : ended ? "Play again" : "Play";
    root.classList.toggle("playing", playing);
    root.classList.toggle("at-start", !started && !playing);
    root.classList.toggle("started", started);
  };

  /** Holds every move under way, and lets them go on. */
  const hold = () => {
    for (const move of moving.values()) {
      if (move.playState === "running") move.pause();
    }
    root.classList.add("paused");
  };
  const release = () => {
    for (const move of moving.values()) {
      if (move.playState === "paused") move.play();
    }
    root.classList.remove("paused");
  };

  // The ledger tape: it adds lines, and never changes one.
  const addTape = (lines: readonly string[] | undefined) => {
    if (tapeLines === undefined || lines === undefined) return;
    for (const old of tapeLines.querySelectorAll("li.fresh")) {
      old.classList.remove("fresh");
    }
    for (const line of lines) {
      const item = document.createElement("li");
      item.className = "fresh";
      item.textContent = line;
      tapeLines.append(item);
    }
  };
  const clearTape = () => {
    tapeLines?.replaceChildren();
  };
  const tapeUpTo = (index: number) => {
    clearTape();
    for (const step of scene.steps.slice(0, index + 1)) addTape(step.tape);
  };

  /** The stations that work now: each lifts, and gets the light. */
  const light = (working: string[]) => {
    for (const station of stations) {
      station.classList.toggle(
        "working",
        working.includes(station.getAttribute("data-station") ?? ""),
      );
    }
  };

  /** What the page says about the step at an index, apart from the scene. */
  const mark = (index: number) => {
    at = Math.min(Math.max(index, 0), last);
    const id = steps[at]?.id ?? "";
    const working = scene.steps.at(at);
    light([working?.station ?? "", ...(working?.also ?? [])]);
    if (caption !== undefined) caption.textContent = steps[at]?.caption ?? "";
    if (label !== undefined) {
      label.textContent = `Step ${String(at + 1)} of ${String(steps.length)}`;
    }
    dots.forEach((dot, index) => {
      if (index === at) dot.setAttribute("aria-current", "step");
      else dot.removeAttribute("aria-current");
    });
    const reached = (stepId: string) =>
      steps.findIndex((one) => one.id === stepId) <= at;
    for (const reveal of reveals) {
      const until = reveal.dataset.untilStep;
      const past =
        until !== undefined &&
        until !== "" &&
        steps.findIndex((one) => one.id === until) < at;
      reveal.hidden = !reached(reveal.dataset.fromStep ?? "") || past;
    }
    if (waysBox !== undefined) waysBox.hidden = at !== last;
    if (back !== undefined) back.disabled = at === 0;
    if (next !== undefined) next.disabled = at === last;
    if (status !== undefined) status.textContent = "";
    if (timeline !== undefined) {
      timeline.value = String(at);
      timeline.setAttribute(
        "aria-valuetext",
        `Step ${String(at + 1)} of ${String(steps.length)}: ${steps[at]?.caption ?? ""}`,
      );
    }
    delete root.dataset.send;
    root.dataset.step = id;
    root.dataset.code = id;
    labelPlay();
  };

  const clearTimer = () => {
    window.clearTimeout(timer);
    timer = undefined;
  };

  /** Leaves a trouble, and the end card. The next step on screen is clean. */
  const leaveTrouble = () => {
    trouble = undefined;
    beat = -1;
    delete root.dataset.trouble;
    delete root.dataset.beat;
  };
  const hideEnd = () => {
    root.classList.remove("ended", "stopped");
    if (endCard !== undefined) endCard.hidden = true;
  };

  // A short look at one trouble, and what to do when it stops by itself.
  let previewDone: ((natural: boolean) => void) | undefined;
  // How long each frame and hold takes, against its own time. 1 but in a short look.
  let pace = 1;

  const halt = () => {
    // A short look cut short still says it has ended.
    const cut = previewDone;
    previewDone = undefined;
    cut?.(false);
    pace = 1;
    clearTimer();
    playing = false;
    leaveTrouble();
    stopMoves(root);
  };

  const schedule = (ms: number) => {
    clearTimer();
    dueAt = performance.now() + ms;
    timer = window.setTimeout(advance, ms);
  };

  /** Puts a step on screen: played through its frames, or settled there. */
  const show = (index: number, step: boolean): number => {
    started = true;
    root.classList.remove("paused");
    hideEnd();
    mark(index);
    const sceneStep = scene.steps.at(at);
    if (step && sceneStep !== undefined) {
      addTape(sceneStep.tape);
      return playFrames(framesOf(sceneStep));
    }
    place(poseAt(scene, at), "settle");
    return 0;
  };

  /** A beat of the trouble: its caption, its tape lines, and its frames. */
  const showBeat = (index: number) => {
    if (trouble === undefined) return;
    beat = index;
    const one = trouble.beats.at(index);
    root.dataset.trouble = trouble.id;
    root.dataset.beat = String(index);
    if (one?.code !== undefined) root.dataset.code = one.code;
    if (one?.station !== undefined) light([one.station, ...(one.also ?? [])]);
    if (caption !== undefined) caption.textContent = one?.caption ?? "";
    addTape(one?.tape);
    const time = one === undefined ? 0 : playFrames(framesOf(one));
    schedule(time + HOLD * pace);
  };

  /** The run is done: the camera pulls back, and the end card shows. */
  const finish = (stopped: boolean, stoppedBy?: string) => {
    clearTimer();
    playing = false;
    if (!stopped) {
      // On a tall phone screen a wide shot can't be read, so the end keeps
      // the last close shot, dimmed, with the buttons under the picture.
      const tall = shown.width / shown.height < TALL;
      const end = (scene.end ?? []).map((frame) => {
        if (!tall) return frame;
        const pose = Object.fromEntries(
          Object.entries(frame.pose).filter(([name]) => name !== CAMERA),
        );
        return { ...frame, pose };
      });
      // Once the camera has pulled back, the robot gives a small nod.
      nod(root, playFrames(end));
      if (caption !== undefined && hooks.end !== undefined) {
        caption.textContent = hooks.end;
      }
    }
    root.classList.add("ended");
    root.classList.toggle("stopped", stopped);
    // A trouble stopped the run: the camera pulls back so all it touched
    // is in frame, when the page says where. Measured in the ended
    // layout, which may give the scene more room.
    const stopPose =
      stopped && stoppedBy !== undefined
        ? hooks.stopShot?.(stoppedBy)
        : undefined;
    if (stopPose !== undefined) {
      playFrames([
        { pose: { [CAMERA]: stopPose }, duration: 900, ease: "inOut" },
      ]);
    }
    if (endCard !== undefined) endCard.hidden = false;
    // Once the job is sent, the phone's ways out go. The end card's
    // buttons are all that is left.
    if (waysBox !== undefined) waysBox.hidden = true;
    // The letter can be read again at the end.
    if (read !== undefined && !stopped) read.hidden = false;
    for (const station of stations) station.classList.remove("working");
    labelPlay();
  };

  /** Plays what comes next, and sets a time for the one after. */
  function advance(): void {
    if (trouble !== undefined && beat >= 0) {
      if (beat < trouble.beats.length - 1) {
        showBeat(beat + 1);
        return;
      }
      // The trouble is handled. The robot wipes its brow.
      wipeBrow(root);
      // A short look stops here, not ended. Play starts the whole run.
      if (previewDone !== undefined) {
        const done = previewDone;
        previewDone = undefined;
        leaveTrouble();
        halt();
        started = false;
        labelPlay();
        done(true);
        return;
      }
      const goOn = trouble.goOn;
      if (goOn === undefined) {
        const stoppedBy = trouble.id;
        leaveTrouble();
        finish(true, stoppedBy);
        return;
      }
      leaveTrouble();
      at = steps.findIndex((one) => one.id === goOn) - 1;
    }
    const nextIndex = at + 1;
    if (trouble !== undefined && steps[nextIndex]?.id === trouble.from) {
      mark(nextIndex);
      showBeat(0);
      return;
    }
    if (nextIndex > last) {
      finish(false);
      return;
    }
    const time = show(nextIndex, true);
    schedule(time + HOLD * pace);
  }

  /**
   * The first shot a run from a step plays: in its steps up to the
   * trouble, if it has one, and then in the trouble's beats.
   */
  const firstShot = (
    index: number,
    chosen?: Trouble,
  ): Partial<Pose> | undefined => {
    const from =
      chosen === undefined
        ? scene.steps.length
        : steps.findIndex((one) => one.id === chosen.from);
    const plays = [
      ...scene.steps.slice(index, Math.max(from, index)),
      ...(chosen?.beats ?? []),
    ];
    for (const one of plays) {
      for (const frame of framesOf(one)) {
        if (Object.hasOwn(frame.pose, CAMERA)) return frame.pose[CAMERA];
      }
    }
    return undefined;
  };

  /** A new run from a step, with a trouble in it or none. */
  const runFrom = (index: number, withTrouble?: Trouble, speed = 1) => {
    halt();
    pace = speed;
    hideEnd();
    closeSheets();
    started = true;
    playing = true;
    trouble = withTrouble;
    beat = -1;
    // Everything back to where it is before that step, then go. On a
    // phone the camera starts on the run's first shot, so no frame shows
    // the whole cast too small to read (direction/24, fix 2).
    const before = poseAt(scene, index - 1);
    const shot =
      hooks.closeFirst?.() === true ? firstShot(index, withTrouble) : undefined;
    if (shot !== undefined) before[CAMERA] = { ...before[CAMERA], ...shot };
    place(before, index === 0 || shot !== undefined ? "now" : "settle");
    tapeUpTo(index - 1);
    at = index - 1;
    labelPlay();
    advance();
  };

  /**
   * A run with a trouble in it. It starts a step or so before it goes
   * wrong, when the page asks, not from the very first step.
   */
  const leadOf = (chosen: Trouble) => {
    const from = steps.findIndex((one) => one.id === chosen.from);
    const lead = hooks.troubleLead;
    return { start: lead === undefined ? 0 : Math.max(0, from - lead), from };
  };
  const runTrouble = (chosen: Trouble, speed = 1) => {
    runFrom(leadOf(chosen).start, chosen, speed);
  };

  /** A jump, by any means, pauses the run and leaves any trouble. */
  const jump = (index: number) => {
    halt();
    closeSheets();
    show(index, false);
    tapeUpTo(at);
  };

  /**
   * A beat of a trouble, put on screen and stopped there, as a link to it
   * opens. Play goes on from it, to the trouble's next beat.
   */
  const openBeat = (chosen: Trouble, index: number) => {
    halt();
    hideEnd();
    closeSheets();
    started = true;
    const from = steps.findIndex((one) => one.id === chosen.from);
    mark(from);
    trouble = chosen;
    beat = index;
    root.dataset.trouble = chosen.id;
    root.dataset.beat = String(index);
    const one = chosen.beats.at(index);
    if (one?.code !== undefined) root.dataset.code = one.code;
    if (one?.station !== undefined) light([one.station, ...(one.also ?? [])]);
    if (caption !== undefined) caption.textContent = one?.caption ?? "";
    tapeUpTo(from - 1);
    for (const each of chosen.beats.slice(0, index + 1)) addTape(each.tape);
    place(poseInTrouble(scene, chosen.id, index), "settle");
    labelPlay();
  };

  /** Plays one way out. From any step, it first goes to the last. */
  const sendBy = (way: string) => {
    const frames = (scene.sends[way] as Frame[] | undefined) ?? [];
    if (frames.length === 0) return;
    if (at !== last || !root.classList.contains("ended")) {
      halt();
      if (at !== last) {
        show(last, false);
        tapeUpTo(last - 1);
      }
    }
    hideEnd();
    playFrames(frames);
    if (waysBox !== undefined) waysBox.hidden = true;
    addTape([hooks.sendTape?.[way] ?? ""].filter((line) => line !== ""));
    root.dataset.send = way;
    const said = wayButtons.find((one) => one.dataset.sendButton === way)
      ?.dataset.said;
    if (status !== undefined) status.textContent = said ?? "";
  };

  const toggle = () => {
    if (playing) {
      left = Math.max(dueAt - performance.now(), 0);
      clearTimer();
      playing = false;
      hold();
      labelPlay();
      return;
    }
    if (!started || root.classList.contains("ended")) {
      runFrom(0);
      return;
    }
    if (root.classList.contains("paused")) {
      release();
      playing = true;
      labelPlay();
      schedule(left);
      return;
    }
    // Stopped on a step after a jump: go on from there.
    playing = true;
    labelPlay();
    advance();
  };

  // The sheets: "Break it" and "Change something".
  function closeSheets(): void {
    for (const sheet of [tray, change]) {
      if (sheet !== undefined) sheet.hidden = true;
    }
    breakButton?.setAttribute("aria-expanded", "false");
    changeButton?.setAttribute("aria-expanded", "false");
  }
  const openSheet = (sheet: HTMLElement | undefined, button?: HTMLElement) => {
    if (sheet === undefined) return;
    const open = sheet.hidden;
    closeSheets();
    sheet.hidden = !open;
    button?.setAttribute("aria-expanded", String(open));
    if (open) sheet.querySelector<HTMLElement>("button, input")?.focus();
  };

  play?.addEventListener("click", toggle);
  opener?.addEventListener("click", () => {
    toggle();
    play?.focus();
  });
  back?.addEventListener("click", () => {
    jump(at - 1);
  });
  next?.addEventListener("click", () => {
    jump(at + 1);
  });
  dots.forEach((dot, index) => {
    dot.addEventListener("click", () => {
      jump(index);
    });
  });
  for (const button of root.querySelectorAll<HTMLButtonElement>(
    '[data-action="replay"]',
  )) {
    button.addEventListener("click", () => {
      runFrom(0);
      play?.focus();
    });
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>(
    '[data-action="break"]',
  )) {
    button.addEventListener("click", () => {
      openSheet(tray, breakButton);
    });
  }
  changeButton?.addEventListener("click", () => {
    openSheet(change, changeButton);
  });
  for (const button of root.querySelectorAll<HTMLButtonElement>(
    '[data-action="close-sheet"]',
  )) {
    button.addEventListener("click", closeSheets);
  }
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeSheets();
  });
  for (const button of root.querySelectorAll<HTMLButtonElement>(
    "[data-trouble]",
  )) {
    button.addEventListener("click", () => {
      const chosen = scene.troubles?.find(
        (one) => one.id === button.dataset.trouble,
      );
      if (chosen !== undefined) runTrouble(chosen);
    });
  }
  root
    .querySelector('[data-action="see-code"]')
    ?.addEventListener("click", () => {
      root.querySelector<HTMLElement>('[data-view="code"]')?.click();
    });
  // Copy link: the address of what is on screen now. In a trouble, the
  // step is the trouble's own beat, from 1.
  root
    .querySelector('[data-action="copy-link"]')
    ?.addEventListener("click", () => {
      const params = new URLSearchParams();
      const troubleId = root.dataset.trouble;
      const beatNow = root.dataset.beat;
      if (troubleId !== undefined && beatNow !== undefined) {
        params.set("trouble", troubleId);
        params.set("step", String(Number(beatNow) + 1));
      } else {
        params.set("step", String(at + 1));
      }
      const view = root.dataset.view;
      if (view !== undefined && view !== "watch") params.set("view", view);
      const job = root.dataset.stageJob ?? "";
      const link = `${window.location.origin}/job/${job}?${params.toString()}`;
      const say = (words: string) => {
        if (status !== undefined) status.textContent = words;
      };
      navigator.clipboard.writeText(link).then(
        () => {
          say("Link copied.");
        },
        () => {
          say(`Copy this link: ${link}`);
        },
      );
    });
  root.querySelector('[data-action="again"]')?.addEventListener("click", () => {
    const step = from?.value ?? steps.at(0)?.id ?? "";
    const begin = hooks.rerun?.(step, note?.value ?? "") ?? step;
    runFrom(
      Math.max(
        steps.findIndex((one) => one.id === begin),
        0,
      ),
    );
  });

  // The letter, opened over the scene, and closed again.
  const showLetter = (open: boolean) => {
    if (letter === undefined) return;
    letter.hidden = !open;
    read?.setAttribute("aria-expanded", String(open));
  };
  read?.addEventListener("click", () => {
    showLetter(letter?.hidden === true);
  });
  root
    .querySelector('[data-action="close-letter"]')
    ?.addEventListener("click", () => {
      showLetter(false);
      read?.focus();
    });

  // The tape: shown on a wide screen, hidden at first on a phone.
  const showTape = (open: boolean) => {
    if (tape === undefined || tapeButton === undefined) return;
    tape.hidden = !open;
    // On a wide screen the tape has its own column, and the scene makes
    // room for it.
    root.classList.toggle("taped", open);
    tapeButton.setAttribute("aria-pressed", String(open));
    tapeButton.textContent = open ? "Hide the tape" : "Show the tape";
  };
  tapeButton?.addEventListener("click", () => {
    showTape(tape?.hidden === true);
  });

  // The ways out: the drawn objects on a wide screen, buttons on a phone.
  for (const way of ways) {
    const send = () => {
      sendBy(way.getAttribute("data-send") ?? "");
    };
    way.addEventListener("click", (event) => {
      event.stopPropagation();
      if (!dragged) send();
    });
    way.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      send();
    });
  }
  for (const button of wayButtons) {
    button.addEventListener("click", () => {
      sendBy(button.dataset.sendButton ?? "");
    });
  }

  // A station is a button: a click, Enter, or Space goes to its step.
  let dragged = false;
  const stepOf = (station: Element) =>
    scene.steps.findIndex(
      (one) => one.station === station.getAttribute("data-station"),
    );
  for (const station of stations) {
    station.addEventListener("click", () => {
      if (dragged) return;
      const index = stepOf(station);
      if (index >= 0) jump(index);
    });
    station.addEventListener("keydown", (event) => {
      if (!(event instanceof KeyboardEvent)) return;
      if (event.key !== "Enter" && event.key !== " ") return;
      if (event.target !== station) return;
      event.preventDefault();
      const index = stepOf(station);
      if (index >= 0) jump(index);
    });
  }

  // The timeline scrubs like a video: between two steps, every part sits
  // part of the way. Let go, and it settles on the nearest step. Its
  // arrow keys move one whole step.
  timeline?.addEventListener("input", () => {
    halt();
    hideEnd();
    started = true;
    const spot = Number(timeline.value);
    mark(Math.round(spot));
    timeline.value = String(spot);
    place(poseBetween(scene, spot), "now");
  });
  timeline?.addEventListener("change", () => {
    jump(Math.round(Number(timeline.value)));
  });
  timeline?.addEventListener("keydown", (event) => {
    const moves: Record<string, number> = {
      ArrowLeft: -1,
      ArrowDown: -1,
      ArrowRight: 1,
      ArrowUp: 1,
    };
    if (!Object.hasOwn(moves, event.key)) return;
    event.preventDefault();
    jump(at + (moves[event.key] ?? 0));
  });

  // The arrow keys move one step, but not in the note box or the list.
  root.addEventListener("keydown", (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement) return;
    if (target instanceof HTMLSelectElement) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      jump(at - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      jump(at + 1);
    }
  });

  // A swipe on the scene: a press and a release far enough apart, and
  // mostly sideways. A drag is never a click on a station.
  let down: { x: number; y: number } | undefined;
  sceneBox?.addEventListener("pointerdown", (event) => {
    down = { x: event.clientX, y: event.clientY };
    dragged = false;
  });
  sceneBox?.addEventListener("dragstart", (event) => {
    event.preventDefault();
  });
  sceneBox?.addEventListener("pointercancel", () => {
    down = undefined;
  });
  sceneBox?.addEventListener("pointerup", (event) => {
    if (down === undefined) return;
    const dx = event.clientX - down.x;
    const dy = event.clientY - down.y;
    down = undefined;
    dragged = Math.hypot(dx, dy) > DRAG;
    if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(dy)) return;
    jump(dx < 0 ? at + 1 : at - 1);
  });

  for (const live of root.querySelectorAll<HTMLElement>("[data-live-only]")) {
    live.hidden = false;
  }
  root.classList.add("live");
  showTape(!window.matchMedia("(max-width: 860px)").matches);
  // The scene opens wide, on the first step, before the first Play.
  mark(0);
  layout();
  place(shownPoses, "now");
  if (sceneBox !== undefined) new ResizeObserver(layout).observe(sceneBox);

  // An address can name a moment: ?step=3, or ?trouble=sent-twice&step=2,
  // with view=code. The page opens there, stopped. An address that names
  // no real moment is left alone, and the page opens at rest.
  const moment = new URLSearchParams(window.location.search);
  const asked = moment.get("step") ?? "";
  const number = /^[1-9][0-9]*$/.test(asked) ? Number(asked) : 0;
  const troubleId = moment.get("trouble");
  if (troubleId === null) {
    if (number >= 1 && number <= steps.length) jump(number - 1);
  } else {
    const chosen = scene.troubles?.find((one) => one.id === troubleId);
    // A step past the trouble's last beat holds its last beat.
    if (chosen !== undefined && number >= 1) {
      openBeat(chosen, Math.min(number, chosen.beats.length) - 1);
    }
  }
  const askedView = moment.get("view");
  if (
    askedView !== null &&
    askedView !== "watch" &&
    /^[a-z]+$/.test(askedView)
  ) {
    root.querySelector<HTMLElement>(`[data-view="${askedView}"]`)?.click();
  }

  return {
    shoot: (camera, duration) => {
      if (!Object.hasOwn(shownPoses, CAMERA)) return;
      playFrames([{ pose: { [CAMERA]: camera }, duration, ease: "inOut" }]);
    },
    preview: (id, done, ms = PREVIEW) => {
      const chosen = scene.troubles?.find((one) => one.id === id);
      if (chosen === undefined) return;
      // Its own time: the steps before it goes wrong, then its beats.
      const { start, from } = leadOf(chosen);
      const own = [...scene.steps.slice(start, from), ...chosen.beats].reduce(
        (sum, one) => sum + durationOf(framesOf(one)) + HOLD,
        0,
      );
      runTrouble(chosen, Math.max(Math.min(1, ms / own), 1 / FASTEST));
      previewDone = done;
    },
    stop: () => {
      halt();
      hideEnd();
      closeSheets();
      mark(0);
      place(
        Object.fromEntries(
          Object.entries(poseAt(scene, -1)).filter(([name]) => name !== CAMERA),
        ),
        "settle",
      );
      tapeUpTo(-1);
      started = false;
      labelPlay();
    },
  };
}
