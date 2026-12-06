// The prior authorization job's wiring for the stage. The player plays
// it like any job. What this adds is the note: a new run sets aside the
// fields the note names, and writes the note on the letter. Everything it
// writes goes in as text.

import { scene, SEND_TAPE } from "../jobs/prior-authorization";
import { demo } from "../lib/prior-auth-demo";
import { planRun, type Run } from "../lib/prior-auth-run";
import { startStage } from "./stage-player";
// The code view, if the page has one. It finds its own panel.
import "./code-view";
// "Copy address" in the bar, if the page offers it.
import "./copy-address";

function fill(root: HTMLElement, run: Run): void {
  for (const part of root.querySelectorAll(
    "[data-field], [data-letter-part]",
  )) {
    const field =
      part.getAttribute("data-field") ??
      part.getAttribute("data-letter-part") ??
      "";
    part.classList.toggle("set-aside", run.setAside.includes(field));
  }
  const names = run.lines
    .filter((line) => line.setAside)
    .map((line) => line.label);
  for (const aside of root.querySelectorAll<HTMLElement>("[data-aside]")) {
    aside.textContent =
      names.length > 0 ? `Set aside, per your note: ${names.join(", ")}.` : "";
    aside.hidden = names.length === 0;
  }
  for (const line of root.querySelectorAll<HTMLElement>("[data-note]")) {
    line.textContent = run.note === "" ? "" : `Note: ${run.note}`;
    line.hidden = run.note === "";
  }
  // The note rides on the job as a sticky note. A long one is cut short
  // there, and read whole on the letter.
  for (const sticky of root.querySelectorAll("[data-sticky]")) {
    sticky.classList.toggle("on", run.note !== "");
    const text = sticky.querySelector("[data-sticky-text]");
    if (text !== null) {
      text.textContent =
        run.note.length > STICKY
          ? `${run.note.slice(0, STICKY - 1)}…`
          : run.note;
    }
  }
}

/** How much of a note fits on the sticky note. */
const STICKY = 22;

for (const root of document.querySelectorAll<HTMLElement>(
  '[data-stage-job="prior-authorization"]',
)) {
  startStage(root, scene, demo.steps, {
    sendTape: SEND_TAPE,
    end: demo.end,
    rerun: (from, note) => {
      const run = planRun(from, note);
      fill(root, run);
      return run.steps[0]?.id ?? from;
    },
  });
}
