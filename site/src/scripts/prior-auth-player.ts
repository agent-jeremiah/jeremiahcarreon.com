// The prior authorization demo's player. Without it, the page still shows
// every step, and CSS moves them. With it, the demo runs once, stops on
// the draft, and offers Print, Fax, Retry, a note, and a run again from a
// named step. Everything it writes into the page goes in as text.

import { demo } from "../lib/prior-auth-demo";
import { planRun, type Run } from "../lib/prior-auth-run";

/** How long each step shows, in milliseconds. The CSS uses the same. */
const STEP = 3500;

const payer =
  demo.record.find((field) => field.key === "payer")?.value ?? "the plan";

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
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const items = [...root.querySelectorAll<HTMLElement>("[data-step]")];
  const nodes = [...root.querySelectorAll<HTMLElement>("[data-node]")];
  const player = need(root, "[data-player]");
  const status = need(player, "[data-status]");
  const note = needInput(player, "[data-note-input]");
  const from = needSelect(player, "[data-from]");
  const button = (action: string) =>
    needButton(player, `[data-action="${action}"]`);
  const pause = button("pause");
  const atDraft = [button("print"), button("fax"), button("retry")];

  let run: Run = planRun("press", "");
  let number = 0;
  let at = 0;
  let timer: number | undefined;
  let paused = false;

  const say = (text: string) => {
    status.textContent = text;
  };

  /** Shows one step, and plays its motion from the start. */
  const show = (id: string) => {
    for (const item of [...items, ...nodes]) item.classList.remove("current");
    // Read the layout once, so the browser starts the motion again.
    root.getBoundingClientRect();
    for (const item of items) {
      if (item.dataset.step === id) item.classList.add("current");
    }
    for (const node of nodes) {
      if (node.dataset.node === id) node.classList.add("current");
    }
  };

  /** Marks the fields the note named, and writes the note on the draft. */
  const fill = () => {
    for (const row of root.querySelectorAll<SVGElement>("[data-field]")) {
      row.classList.toggle(
        "set-aside",
        run.setAside.includes(row.dataset.field ?? ""),
      );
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

  const ready = (on: boolean) => {
    for (const one of atDraft) one.disabled = !on;
    pause.disabled = on;
  };

  const finish = () => {
    timer = undefined;
    say(`Run ${String(number)} is done. The draft is ready.`);
    ready(true);
  };

  const next = () => {
    if (at >= run.steps.length) {
      finish();
      return;
    }
    const step = run.steps[at];
    show(step.id);
    say(
      `Run ${String(number)}, step ${String(at + 1)} of ${String(run.steps.length)}: ${step.title}.`,
    );
    at += 1;
    timer = window.setTimeout(next, STEP);
  };

  const start = (step: string) => {
    window.clearTimeout(timer);
    run = planRun(step, note.value);
    number += 1;
    at = 0;
    paused = false;
    root.classList.remove("paused");
    pause.textContent = "Pause";
    ready(false);
    fill();
    if (reduce) {
      finish();
      return;
    }
    next();
  };

  pause.addEventListener("click", () => {
    paused = !paused;
    root.classList.toggle("paused", paused);
    pause.textContent = paused ? "Play" : "Pause";
    if (paused) {
      window.clearTimeout(timer);
    } else {
      timer = window.setTimeout(next, STEP);
    }
  });
  button("print").addEventListener("click", () => {
    window.print();
  });
  button("fax").addEventListener("click", () => {
    say(`Faxed to ${payer}. This is a demo, so nothing was sent.`);
  });
  button("retry").addEventListener("click", () => {
    start("press");
  });
  button("again").addEventListener("click", () => {
    start(from.value);
  });

  player.hidden = false;
  root.classList.add("live");
  start("press");
}
