// The prior authorization demo's player. Without it, the page shows the
// steps as a plain list. With it, the demo waits on step 1 for Play. The
// step names jump to a step, and Previous, Next, the arrow keys, and a
// swipe move one step. Any of those pauses the run. On the letter, Mail,
// Fax, and Email each play their own animation, and Retry, a note, and a
// run again from a named step start a new run. Everything the script
// writes into the page goes in as text.

import { demo } from "../lib/prior-auth-demo";
import { planRun, type Run } from "../lib/prior-auth-run";

/** How long each step shows while the demo plays, in milliseconds. */
const STEP = 3500;
/** How far a swipe has to go sideways, in pixels. */
const SWIPE = 50;

const payer =
  demo.record.find((field) => field.key === "payer")?.value ?? "the plan";
const last = demo.steps.length - 1;
const first = demo.steps[0]?.id ?? "";

function need(root: ParentNode, selector: string): HTMLElement {
  const found = root.querySelector(selector);
  if (!(found instanceof HTMLElement)) {
    throw new Error(`The demo has no ${selector}.`);
  }
  return found;
}

function needInput(root: ParentNode, selector: string): HTMLInputElement {
  const found = need(root, selector);
  if (!(found instanceof HTMLInputElement)) {
    throw new Error(`The demo's ${selector} is not a text box.`);
  }
  return found;
}

function needSelect(root: ParentNode, selector: string): HTMLSelectElement {
  const found = need(root, selector);
  if (!(found instanceof HTMLSelectElement)) {
    throw new Error(`The demo's ${selector} is not a list.`);
  }
  return found;
}

function needButton(root: ParentNode, selector: string): HTMLButtonElement {
  const found = need(root, selector);
  if (!(found instanceof HTMLButtonElement)) {
    throw new Error(`The demo's ${selector} is not a button.`);
  }
  return found;
}

export function startPlayer(root: HTMLElement): void {
  const items = [...root.querySelectorAll<HTMLElement>("[data-step]")];
  const nodes = [...root.querySelectorAll<HTMLButtonElement>("[data-node]")];
  const scenes = [...root.querySelectorAll<SVGElement>("[data-scene]")];
  const stage = need(root, "[data-stage]");
  const player = need(root, "[data-player]");
  const status = need(player, "[data-status]");
  const note = needInput(player, "[data-note-input]");
  const from = needSelect(player, "[data-from]");
  const play = needButton(player, '[data-action="play"]');
  const previous = needButton(player, '[data-action="previous"]');
  const next = needButton(player, '[data-action="next"]');
  const retry = needButton(player, '[data-action="retry"]');
  const again = needButton(player, '[data-action="again"]');
  const sends = demo.sends.map((send) => ({
    ...send,
    button: needButton(player, `[data-send="${send.id}"]`),
  }));

  let run: Run = planRun(first, "");
  let at = 0;
  let playing = false;
  let timer: number | undefined;

  const say = (text: string) => {
    status.textContent = text;
  };

  const where = () =>
    `Step ${String(at + 1)} of ${String(demo.steps.length)}: ${demo.steps[at]?.title ?? ""}.`;

  /** Puts one step on screen, and plays its motion from the start. */
  const show = (index: number) => {
    at = Math.min(Math.max(index, 0), last);
    const id = demo.steps[at]?.id;
    for (const item of items) item.classList.remove("current");
    // Read the layout once, so the browser starts the motion again.
    root.getBoundingClientRect();
    for (const item of items) {
      if (item.dataset.step === id) item.classList.add("current");
    }
    for (const node of nodes) {
      if (node.dataset.node === id) node.setAttribute("aria-current", "step");
      else node.removeAttribute("aria-current");
    }
    for (const scene of scenes) scene.classList.remove("on");
    previous.disabled = at === 0;
    next.disabled = at === last;
    for (const send of sends) send.button.disabled = at !== last;
    retry.disabled = at !== last;
    say(where());
  };

  const halt = () => {
    window.clearTimeout(timer);
    timer = undefined;
    playing = false;
    play.textContent = "Play";
  };

  const tick = () => {
    if (at >= last) {
      halt();
      root.classList.remove("paused");
      say("The letter is ready.");
      return;
    }
    show(at + 1);
    timer = window.setTimeout(tick, STEP);
  };

  const go = () => {
    playing = true;
    root.classList.remove("paused");
    play.textContent = "Pause";
    timer = window.setTimeout(tick, STEP);
  };

  /** A jump to a step, by any means, pauses the run. */
  const jump = (index: number) => {
    if (playing) {
      halt();
      root.classList.add("paused");
    }
    show(index);
  };

  /** Marks the fields the note named, and writes the note on the letter. */
  const fill = () => {
    for (const part of root.querySelectorAll("[data-field], [data-part]")) {
      const field =
        part.getAttribute("data-field") ?? part.getAttribute("data-part") ?? "";
      part.classList.toggle("set-aside", run.setAside.includes(field));
    }
    const names = run.lines
      .filter((line) => line.setAside)
      .map((line) => line.label);
    for (const aside of root.querySelectorAll<HTMLElement>("[data-aside]")) {
      aside.textContent =
        names.length > 0
          ? `Set aside, per your note: ${names.join(", ")}.`
          : "";
      aside.hidden = names.length === 0;
    }
    for (const line of root.querySelectorAll<HTMLElement>("[data-note]")) {
      line.textContent = run.note === "" ? "" : `Note: ${run.note}`;
      line.hidden = run.note === "";
    }
  };

  /** A new run, from a named step, with the note in the box. */
  const start = (step: string) => {
    halt();
    run = planRun(step, note.value);
    fill();
    show(demo.steps.findIndex((one) => one.id === run.steps[0]?.id));
    go();
  };

  play.addEventListener("click", () => {
    if (playing) {
      halt();
      root.classList.add("paused");
      return;
    }
    // From the letter, Play starts over. Elsewhere it goes on.
    if (at === last) show(0);
    else say(where());
    go();
  });
  previous.addEventListener("click", () => {
    jump(at - 1);
  });
  next.addEventListener("click", () => {
    jump(at + 1);
  });
  nodes.forEach((node, index) => {
    node.addEventListener("click", () => {
      jump(index);
    });
  });
  for (const send of sends) {
    send.button.addEventListener("click", () => {
      for (const scene of scenes) scene.classList.remove("on");
      // Read the layout once, so the animation starts from its start.
      root.getBoundingClientRect();
      for (const scene of scenes) {
        if (scene.dataset.scene === send.id) scene.classList.add("on");
      }
      say(`${send.done} to ${payer}. This is a demo, so nothing was sent.`);
    });
  }
  retry.addEventListener("click", () => {
    start(first);
  });
  again.addEventListener("click", () => {
    start(from.value);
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

  // A swipe: a press and a release far enough apart, mostly sideways.
  let down: { x: number; y: number } | undefined;
  stage.addEventListener("pointerdown", (event) => {
    down = { x: event.clientX, y: event.clientY };
  });
  stage.addEventListener("pointerup", (event) => {
    if (down === undefined) return;
    const dx = event.clientX - down.x;
    const dy = event.clientY - down.y;
    down = undefined;
    if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(dy)) return;
    jump(dx < 0 ? at + 1 : at - 1);
  });

  for (const list of root.querySelectorAll<HTMLElement>("[data-nodes]")) {
    list.hidden = false;
  }
  player.hidden = false;
  root.classList.add("live");
  fill();
  show(0);
  say(`${where()} Press Play to start.`);
}
