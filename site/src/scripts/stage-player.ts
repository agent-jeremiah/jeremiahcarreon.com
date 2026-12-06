// The stage's player. It plays any job's scene: the same buttons, the
// same keys, and the same motion, from the scene's data. A job's own
// script hands it the scene, the steps, and, if the job has them, what a
// new run does with a note.
//
// Every part moves through the browser's animation interface, and holds
// where it ends. So nothing writes a style into the page, and the policy
// that allows styles only from this site's files still holds. With
// reduced motion, every move takes no time.

import {
  keyframesFor,
  poseAt,
  transformOf,
  type MoveFrame,
  type Pose,
  type Scene,
} from "../lib/stage";

export interface StageStep {
  id: string;
  title: string;
  caption: string;
}

export interface StageHooks {
  /** A new run, from a step, with the note in the box. Returns the step to start on. */
  rerun?: (from: string, note: string) => string;
}

/** How long each step stays on screen while the job plays, in milliseconds. */
const STEP = 3000;
/** How long a part takes to move to the next step. */
const MOVE = 900;
/** How long it takes to settle after a jump. */
const SETTLE = 350;
/** How far a swipe has to go sideways, in pixels. */
const SWIPE = 50;
const EASE = "cubic-bezier(0.65, 0, 0.35, 1)";

// A pen stroke has a path length of 1. Its dash offset is how much of it
// is still to draw.
const frameOf = (pose: Pose): Keyframe => ({
  transform: transformOf(pose),
  opacity: String(pose.o),
  strokeDashoffset: String(1 - pose.d),
  easing: EASE,
});

const asKeyframes = (frames: MoveFrame[]): Keyframe[] =>
  frames.map((frame) => ({
    ...frameOf(frame.pose),
    offset: frame.offset,
    easing: frame.easing,
  }));

function find<T extends Element>(
  root: ParentNode,
  selector: string,
  kind: abstract new () => T,
): T | undefined {
  const found = root.querySelector(selector);
  return found instanceof kind ? found : undefined;
}

export function startStage(
  root: HTMLElement,
  scene: Scene,
  steps: StageStep[],
  hooks: StageHooks = {},
): void {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const last = steps.length - 1;
  const parts = new Map<string, Element>();
  for (const part of root.querySelectorAll("[data-part]")) {
    parts.set(part.getAttribute("data-part") ?? "", part);
  }
  const stations = [...root.querySelectorAll("[data-station]")];
  const dots = [...root.querySelectorAll<HTMLButtonElement>("[data-dot]")];
  const reveals = [...root.querySelectorAll<HTMLElement>("[data-from-step]")];
  const sends = [...root.querySelectorAll<HTMLButtonElement>("[data-send]")];
  const caption = find(root, "[data-caption]", HTMLElement);
  const label = find(root, "[data-step-label]", HTMLElement);
  const status = find(root, "[data-status]", HTMLElement);
  const play = find(root, '[data-action="play"]', HTMLButtonElement);
  const back = find(root, '[data-action="back"]', HTMLButtonElement);
  const next = find(root, '[data-action="next"]', HTMLButtonElement);
  const retry = find(root, '[data-action="retry"]', HTMLButtonElement);
  const again = find(root, '[data-action="again"]', HTMLButtonElement);
  const note = find(root, "[data-note-input]", HTMLInputElement);
  const from = find(root, "[data-from]", HTMLSelectElement);
  const sceneBox = find(root, "[data-scene]", Element);

  const shown: Record<string, Pose> = poseAt(scene, 0);
  const moving = new Map<string, Animation>();
  let at = 0;
  let playing = false;
  let timer: number | undefined;

  /** Moves each named part through its keyframes, from where it is now. */
  const animate = (
    name: string,
    frames: Keyframe[],
    duration: number,
    delay: number,
  ) => {
    const part = parts.get(name);
    if (part === undefined) return;
    moving.get(name)?.cancel();
    moving.set(
      name,
      part.animate(frames, {
        duration: reduce ? 0 : duration,
        delay: reduce ? 0 : delay,
        fill: "both",
      }),
    );
  };

  /** Moves every part to where it sits at a step. */
  const pose = (index: number, step: boolean) => {
    const target = poseAt(scene, index);
    const delays = step ? (scene.steps[index]?.delays ?? {}) : {};
    for (const [name, to] of Object.entries(target)) {
      const was = shown[name] ?? to;
      animate(
        name,
        asKeyframes(keyframesFor(was, to, step && !reduce)),
        step ? MOVE : SETTLE,
        delays[name] ?? 0,
      );
      shown[name] = to;
    }
  };

  const labelPlay = () => {
    if (play === undefined) return;
    play.textContent = playing ? "Pause" : at === last ? "Play again" : "Play";
    root.classList.toggle("playing", playing);
    root.classList.toggle("at-start", at === 0 && !playing);
  };

  /**
   * On a narrow screen the scene scrolls sideways. It follows the job, so
   * the stations at work stay in view: it centers on the middle of them.
   */
  const follow = (names: (string | undefined)[]) => {
    if (sceneBox === undefined) return;
    if (sceneBox.scrollWidth <= sceneBox.clientWidth) return;
    const spots = names.flatMap((name) => {
      if (name === undefined) return [];
      const target = root.querySelector(`[data-station="${name}"]`);
      return target === null ? [] : [target.getBoundingClientRect()];
    });
    if (spots.length === 0) return;
    const box = sceneBox.getBoundingClientRect();
    const left = Math.min(...spots.map((spot) => spot.left));
    const right = Math.max(...spots.map((spot) => spot.right));
    const middle = (left + right) / 2 - box.left + sceneBox.scrollLeft;
    sceneBox.scrollTo({
      left: middle - sceneBox.clientWidth / 2,
      behavior: reduce ? "auto" : "smooth",
    });
  };

  /** The waits that move the view along with a way out. */
  let following: number[] = [];
  const stopFollowing = () => {
    for (const wait of following) window.clearTimeout(wait);
    following = [];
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

  /** Puts a step on screen. A step forward while playing moves at full length. */
  const show = (index: number, step: boolean) => {
    at = Math.min(Math.max(index, 0), last);
    const id = steps[at]?.id ?? "";
    const working = scene.steps[at]?.station;
    for (const station of stations) {
      station.classList.toggle(
        "working",
        station.getAttribute("data-station") === working,
      );
    }
    stopFollowing();
    root.classList.remove("paused");
    pose(at, step);
    follow([working]);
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
      reveal.hidden = !reached(reveal.dataset.fromStep ?? "");
    }
    if (back !== undefined) back.disabled = at === 0;
    if (next !== undefined) next.disabled = at === last;
    for (const send of sends) send.disabled = at !== last;
    if (retry !== undefined) retry.disabled = at !== last;
    if (status !== undefined) status.textContent = "";
    delete root.dataset.send;
    root.dataset.step = id;
    labelPlay();
  };

  const halt = () => {
    window.clearTimeout(timer);
    timer = undefined;
    playing = false;
  };

  const tick = () => {
    if (at >= last) {
      halt();
      labelPlay();
      return;
    }
    show(at + 1, true);
    timer = window.setTimeout(tick, STEP);
  };

  const go = () => {
    playing = true;
    labelPlay();
    timer = window.setTimeout(tick, STEP);
  };

  /** A jump, by any means, pauses the run. */
  const jump = (index: number) => {
    halt();
    show(index, index === at + 1);
  };

  /** Plays one way out, such as mail, frame by frame, as one motion per part. */
  const sendBy = (way: string) => {
    const frames = scene.sends[way] ?? [];
    const total = frames.reduce((sum, one) => sum + (one.duration ?? 0), 0);
    const names = new Set(frames.flatMap((one) => Object.keys(one.pose)));
    for (const name of names) {
      if (!Object.hasOwn(shown, name)) continue;
      let now = shown[name];
      const keyframes: Keyframe[] = [{ ...frameOf(now), offset: 0 }];
      let time = 0;
      for (const frame of frames) {
        time += frame.duration ?? 0;
        now = { ...now, ...frame.pose[name] };
        keyframes.push({
          ...frameOf(now),
          offset: total === 0 ? 1 : time / total,
        });
      }
      animate(name, keyframes, total, 0);
      shown[name] = now;
    }
    stopFollowing();
    let start = 0;
    for (const frame of frames) {
      const look = frame.follow ?? [];
      following.push(
        window.setTimeout(
          () => {
            follow(look);
          },
          reduce ? 0 : start,
        ),
      );
      start += frame.duration ?? 0;
    }
    root.dataset.send = way;
  };

  const start = (step: string) => {
    halt();
    const begin = hooks.rerun?.(step, note?.value ?? "") ?? step;
    show(
      Math.max(
        steps.findIndex((one) => one.id === begin),
        0,
      ),
      false,
    );
    go();
  };

  play?.addEventListener("click", () => {
    if (playing) {
      halt();
      hold();
      labelPlay();
      return;
    }
    if (at === last) show(0, false);
    else release();
    go();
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
  for (const send of sends) {
    send.addEventListener("click", () => {
      sendBy(send.dataset.send ?? "");
      if (status !== undefined) status.textContent = send.dataset.said ?? "";
    });
  }
  retry?.addEventListener("click", () => {
    start(steps[0]?.id ?? "");
  });
  again?.addEventListener("click", () => {
    start(from?.value ?? steps.at(0)?.id ?? "");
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
  // mostly sideways.
  let down: { x: number; y: number } | undefined;
  sceneBox?.addEventListener("pointerdown", (event) => {
    if (event instanceof PointerEvent) {
      down = { x: event.clientX, y: event.clientY };
    }
  });
  sceneBox?.addEventListener("dragstart", (event) => {
    event.preventDefault();
  });
  sceneBox?.addEventListener("pointercancel", () => {
    down = undefined;
  });
  sceneBox?.addEventListener("pointerup", (event) => {
    if (down === undefined || !(event instanceof PointerEvent)) return;
    const dx = event.clientX - down.x;
    const dy = event.clientY - down.y;
    down = undefined;
    if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(dy)) return;
    jump(dx < 0 ? at + 1 : at - 1);
  });

  for (const live of root.querySelectorAll<HTMLElement>("[data-live-only]")) {
    live.hidden = false;
  }
  for (const list of root.querySelectorAll<HTMLElement>("[data-steps-list]")) {
    list.hidden = true;
  }
  root.classList.add("live");
  show(0, false);
}
