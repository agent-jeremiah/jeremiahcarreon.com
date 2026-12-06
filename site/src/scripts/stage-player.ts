// The stage's player. It plays any job's scene: the same buttons, the
// same keys, and the same motion, from the scene's data. A job's own
// script hands it the scene, the steps, and, if the job has them, what a
// new run does with a note.
//
// The machine is the control: a station is a button that goes to its
// step, and a timeline under the scene scrubs like a video. Play, Back,
// Next, the dots, the arrow keys, and a swipe do too.
//
// Every part moves through the browser's animation interface, and holds
// where it ends. So nothing writes a style into the page, and the policy
// that allows styles only from this site's files still holds. With
// reduced motion, every move takes no time.

import {
  keyframesFor,
  openingPose,
  poseAt,
  poseBetween,
  poseInFailure,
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
/** A press that moves further than this is a drag, not a click. */
const DRAG = 6;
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
  // The title card's own Play, before the job starts.
  const opener = find(root, '[data-action="start"]', HTMLButtonElement);
  const back = find(root, '[data-action="back"]', HTMLButtonElement);
  const next = find(root, '[data-action="next"]', HTMLButtonElement);
  const retry = find(root, '[data-action="retry"]', HTMLButtonElement);
  const again = find(root, '[data-action="again"]', HTMLButtonElement);
  // Plays the job's failing run, if it has one.
  const fail = find(root, '[data-action="fail"]', HTMLButtonElement);
  const note = find(root, "[data-note-input]", HTMLInputElement);
  const from = find(root, "[data-from]", HTMLSelectElement);
  const timeline = find(root, "[data-timeline]", HTMLInputElement);
  const sceneBox = find(root, "[data-scene]", Element);

  const shown: Record<string, Pose> = openingPose(scene);
  const moving = new Map<string, Animation>();
  let at = 0;
  let playing = false;
  let started = false;
  let timer: number | undefined;
  // In a failing run: the step that goes wrong, its beats, and the beat
  // on screen. Not in one, the beat is -1.
  const beats = scene.failure?.beats ?? [];
  const failAt = steps.findIndex((one) => one.id === scene.failure?.at);
  let failing = false;
  let beat = -1;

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

  /** Moves every part to a pose: with weight on a step, straight otherwise. */
  const place = (
    target: Record<string, Pose>,
    how: "step" | "settle" | "now",
    delays: Record<string, number> = {},
  ) => {
    for (const [name, to] of Object.entries(target)) {
      const was = shown[name] ?? to;
      animate(
        name,
        asKeyframes(keyframesFor(was, to, how === "step" && !reduce)),
        how === "step" ? MOVE : how === "settle" ? SETTLE : 0,
        how === "step" ? (delays[name] ?? 0) : 0,
      );
      shown[name] = to;
    }
  };

  const labelPlay = () => {
    if (play === undefined) return;
    play.textContent = playing ? "Pause" : at === last ? "Play again" : "Play";
    root.classList.toggle("playing", playing);
    root.classList.toggle("at-start", !started && !playing);
    // Once the job has started, the title card gives way to the scene.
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

  /** What the page says about the step at an index, apart from the scene. */
  const mark = (index: number) => {
    at = Math.min(Math.max(index, 0), last);
    const id = steps[at]?.id ?? "";
    const working = scene.steps[at]?.station;
    for (const station of stations) {
      station.classList.toggle(
        "working",
        station.getAttribute("data-station") === working,
      );
    }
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
    if (timeline !== undefined) {
      timeline.setAttribute(
        "aria-valuetext",
        `Step ${String(at + 1)} of ${String(steps.length)}: ${steps[at]?.caption ?? ""}`,
      );
    }
    delete root.dataset.send;
    root.dataset.step = id;
    labelPlay();
  };

  /** Puts a step on screen. A step forward while playing moves with weight. */
  const show = (index: number, step: boolean) => {
    started = true;
    root.classList.remove("paused");
    mark(index);
    if (timeline !== undefined) timeline.value = String(at);
    place(
      poseAt(scene, at),
      step ? "step" : "settle",
      scene.steps[at]?.delays ?? {},
    );
  };

  /** Leaves a failing run. The next step on screen is clean. */
  const leaveFailure = () => {
    failing = false;
    beat = -1;
    delete root.dataset.beat;
  };

  const halt = () => {
    window.clearTimeout(timer);
    timer = undefined;
    playing = false;
    leaveFailure();
  };

  /** Puts a beat of the failing run on screen, with its caption. */
  const showBeat = (index: number) => {
    beat = index;
    root.dataset.beat = String(index);
    if (caption !== undefined)
      caption.textContent = beats[index]?.caption ?? "";
    place(poseInFailure(scene, index), "step", beats[index]?.delays ?? {});
  };

  const tick = () => {
    // At the step that goes wrong, its beats play first, one per tick.
    if (failing && at === failAt && beat < beats.length - 1) {
      showBeat(beat + 1);
      timer = window.setTimeout(tick, STEP);
      return;
    }
    if (failing && beat >= 0) leaveFailure();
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
    root.dataset.send = way;
  };

  /**
   * A new run, from a named step, with the note in the box. The job rides
   * back along the line to that step, and runs again from there.
   */
  const start = (step: string) => {
    halt();
    const begin = hooks.rerun?.(step, note?.value ?? "") ?? step;
    show(
      Math.max(
        steps.findIndex((one) => one.id === begin),
        0,
      ),
      true,
    );
    go();
  };

  /** A run from the start where one step goes wrong, and recovers. */
  const failRun = () => {
    halt();
    show(0, false);
    failing = true;
    go();
  };

  const toggle = () => {
    if (playing) {
      halt();
      hold();
      labelPlay();
      return;
    }
    // The first Play moves the camera in. From the end, it starts over.
    if (!started) show(0, true);
    else if (at === last) show(0, false);
    else release();
    go();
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
  for (const send of sends) {
    send.addEventListener("click", () => {
      sendBy(send.dataset.send ?? "");
      if (status !== undefined) status.textContent = send.dataset.said ?? "";
    });
  }
  retry?.addEventListener("click", () => {
    start(steps[0]?.id ?? "");
  });
  fail?.addEventListener("click", failRun);
  again?.addEventListener("click", () => {
    start(from?.value ?? steps.at(0)?.id ?? "");
  });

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
    started = true;
    const spot = Number(timeline.value);
    mark(Math.round(spot));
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
    if (event instanceof PointerEvent) {
      down = { x: event.clientX, y: event.clientY };
      dragged = false;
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
    dragged = Math.hypot(dx, dy) > DRAG;
    if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(dy)) return;
    jump(dx < 0 ? at + 1 : at - 1);
  });

  for (const live of root.querySelectorAll<HTMLElement>("[data-live-only]")) {
    live.hidden = false;
  }
  root.classList.add("live");
  // The scene opens wide, on the first step, before the first Play.
  mark(0);
  place(shown, "now");
}
