// The code view's script. Watch and Code are two views of the same run,
// as tabs in the screen's top strip. The first time Code opens, it
// imports the sample as a script of this site's, so the page loads no
// code until a visitor asks. The player marks the part of the code the
// run is on (data-code on the stage) and the trouble it is in, if any. The
// view lights those lines, in whichever file holds them, and scrolls them
// near the top of the pane. Everything it writes goes in as text.

import type { CodeLine, Mark, Sample } from "../lib/code-build";
import type { TraceBeat } from "../lib/code-sample";

interface Loaded {
  default: Sample;
}

/** A mark of the sample's, or none. */
const markOf = (sample: Sample, key: string): Mark | undefined =>
  Object.hasOwn(sample.marks, key) ? sample.marks[key] : undefined;

/** A recorded run of the sample's, or the main one. */
const traceOf = (sample: Sample, run: string): TraceBeat[] =>
  Object.hasOwn(sample.traces, run)
    ? sample.traces[run]
    : Object.hasOwn(sample.traces, "main")
      ? sample.traces.main
      : [];

const isSample = (value: unknown): value is Loaded =>
  typeof value === "object" && value !== null && "default" in value;

function lineOf(number: number, pieces: CodeLine): HTMLElement {
  const line = document.createElement("span");
  line.className = "line";
  line.dataset.line = String(number);
  const no = document.createElement("span");
  no.className = "no";
  no.textContent = String(number);
  no.setAttribute("aria-hidden", "true");
  const text = document.createElement("span");
  text.className = "tx";
  for (const [kind, piece] of pieces) {
    if (kind === "") {
      text.append(piece);
      continue;
    }
    const span = document.createElement("span");
    span.className = kind;
    span.textContent = piece;
    text.append(span);
  }
  line.append(no, text);
  return line;
}

function start(root: HTMLElement, panel: HTMLElement): void {
  const tabs = [...root.querySelectorAll<HTMLButtonElement>("[data-view]")];
  const langs = [...panel.querySelectorAll<HTMLButtonElement>("[data-lang]")];
  const files = panel.querySelector<HTMLElement>("[data-files]");
  const code = panel.querySelector<HTMLElement>("[data-code]");
  const body = panel.querySelector<HTMLElement>("[data-code-body]");
  const values = panel.querySelector<HTMLElement>("[data-values]");
  const cache = new Map<string, Sample>();
  let sample: Sample | undefined;
  let file = "";
  let shownMark = "";

  /** The marked part of the code the run is on, and the run it is in. */
  const where = () => ({
    part: root.dataset.code ?? root.dataset.step ?? "",
    step: root.dataset.step ?? "",
    run: root.dataset.trouble ?? "main",
  });

  const showValues = () => {
    if (values === null || sample === undefined) return;
    const { part, step, run } = where();
    const trace = traceOf(sample, run);
    const merged: Record<string, string> = {};
    for (const beat of trace) {
      if (beat.step === part) Object.assign(merged, beat.data);
    }
    // A trouble's own mark has no beat of its own in some runs. Then the
    // values are the step's.
    if (Object.keys(merged).length === 0) {
      for (const beat of trace) {
        if (beat.step === step) Object.assign(merged, beat.data);
      }
    }
    values.replaceChildren();
    for (const [key, value] of Object.entries(merged)) {
      const term = document.createElement("dt");
      term.textContent = key;
      const said = document.createElement("dd");
      said.textContent = value;
      values.append(term, said);
    }
  };

  /** Lights the lines the run is on, and brings them near the top. */
  const light = () => {
    if (code === null || body === null || sample === undefined) return;
    const { part, step } = where();
    const mark = markOf(sample, part) ?? markOf(sample, step);
    const lines = [...code.querySelectorAll<HTMLElement>(".line")];
    let first: HTMLElement | undefined;
    for (const line of lines) {
      const number = Number(line.dataset.line);
      const on =
        mark !== undefined &&
        mark.file === file &&
        number >= mark.start &&
        number <= mark.end;
      line.classList.toggle("on", on);
      if (on && first === undefined) first = line;
    }
    if (first !== undefined && !panel.hidden) {
      const gap =
        first.getBoundingClientRect().top - body.getBoundingClientRect().top;
      body.scrollTop = Math.max(body.scrollTop + gap - 12, 0);
    }
    showValues();
  };

  const showFile = (path: string) => {
    if (code === null || files === null || sample === undefined) return;
    const chosen = sample.files.find((one) => one.path === path);
    if (chosen === undefined) return;
    file = path;
    code.replaceChildren(
      ...chosen.lines.map((pieces, at) => lineOf(at + 1, pieces)),
    );
    for (const tab of files.querySelectorAll<HTMLButtonElement>("button")) {
      tab.setAttribute("aria-pressed", String(tab.dataset.file === path));
    }
    light();
  };

  /** When the run moves on, the view follows it, into another file if need be. */
  const follow = () => {
    if (sample === undefined) return;
    const { part, step } = where();
    const key = `${part}|${step}`;
    const mark = markOf(sample, part) ?? markOf(sample, step);
    if (key !== shownMark && mark !== undefined && mark.file !== file) {
      shownMark = key;
      showFile(mark.file);
      return;
    }
    shownMark = key;
    light();
  };

  const showSample = (loaded: Sample) => {
    sample = loaded;
    if (files === null) return;
    files.replaceChildren(
      ...loaded.files.map((one) => {
        const tab = document.createElement("button");
        tab.type = "button";
        tab.dataset.file = one.path;
        tab.textContent = one.title;
        tab.title = one.path;
        tab.addEventListener("click", () => {
          showFile(one.path);
        });
        return tab;
      }),
    );
    const { part, step } = where();
    const mark = markOf(loaded, part) ?? markOf(loaded, step);
    shownMark = `${part}|${step}`;
    showFile(mark?.file ?? loaded.flow);
  };

  const load = async (lang: HTMLButtonElement) => {
    for (const one of langs) {
      one.setAttribute("aria-pressed", String(one === lang));
    }
    const id = lang.dataset.lang ?? "";
    const cached = cache.get(id);
    if (cached !== undefined) {
      showSample(cached);
      return;
    }
    const loaded: unknown = await import(
      /* @vite-ignore */ lang.dataset.src ?? ""
    );
    if (!isSample(loaded)) return;
    cache.set(id, loaded.default);
    showSample(loaded.default);
  };

  const panels = [...root.querySelectorAll<HTMLElement>("[data-panel]")];
  const open = (view: string) => {
    const coding = view === "code";
    root.classList.toggle("coding", coding);
    // Any tab but Watch shows its panel beside the scene.
    root.classList.toggle("paneled", view !== "watch");
    root.dataset.view = view;
    for (const one of panels) one.hidden = one.dataset.panel !== view;
    for (const tab of tabs) {
      const chosen = tab.dataset.view === view;
      tab.setAttribute("aria-selected", String(chosen));
      // The tabs take one stop for the keyboard: the chosen one.
      tab.tabIndex = chosen ? 0 : -1;
    }
    const first = langs.find(
      (one) => one.getAttribute("aria-pressed") === "true",
    );
    if (coding && sample === undefined && first !== undefined) {
      void load(first);
    } else if (coding) {
      light();
    }
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => {
      open(tab.dataset.view ?? "watch");
    });
    // The arrow keys move between the tabs, as tabs do.
    tab.addEventListener("keydown", (event) => {
      const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };
      if (!Object.hasOwn(moves, event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const next = tabs.at((index + (moves[event.key] ?? 0)) % tabs.length);
      if (next === undefined) return;
      open(next.dataset.view ?? "watch");
      next.focus();
    });
  });
  for (const lang of langs) {
    lang.addEventListener("click", () => {
      void load(lang);
    });
  }
  // The player marks the step, the part of the code, and the trouble on
  // the stage. The view follows them.
  new MutationObserver(follow).observe(root, {
    attributes: true,
    attributeFilter: ["data-step", "data-code", "data-trouble"],
  });
}

for (const panel of document.querySelectorAll<HTMLElement>(
  "[data-code-view]",
)) {
  const root = panel.closest<HTMLElement>("[data-stage]");
  if (root !== null) start(root, panel);
}
