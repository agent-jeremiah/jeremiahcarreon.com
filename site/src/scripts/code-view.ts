// The code view's script. Watch and Code are two views of the same run.
// The first time Code opens, it imports the sample as a script of this
// site's, so the page loads no code until a visitor asks. The mark on the
// code follows the step the player is on, and in a failing run, the beat.
// Everything it writes goes in as text.

import type { CodeLine, Sample } from "../lib/code-build";

interface Loaded {
  default: Sample;
}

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
  line.append(no);
  for (const [kind, text] of pieces) {
    if (kind === "") {
      line.append(text);
      continue;
    }
    const piece = document.createElement("span");
    piece.className = kind;
    piece.textContent = text;
    line.append(piece);
  }
  return line;
}

function start(root: HTMLElement, panel: HTMLElement): void {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-view]")];
  const langs = [...panel.querySelectorAll<HTMLButtonElement>("[data-lang]")];
  const files = panel.querySelector<HTMLElement>("[data-files]");
  const code = panel.querySelector<HTMLElement>("[data-code]");
  const body = panel.querySelector<HTMLElement>("[data-code-body]");
  const values = panel.querySelector<HTMLElement>("[data-values]");
  const beatCode = JSON.parse(panel.dataset.beatCode ?? "[]") as string[];
  const cache = new Map<string, Sample>();
  let sample: Sample | undefined;
  let file = "";

  /** Where the run is: the marked part of the code, and whether it fails. */
  const where = () => {
    const beat = Number(root.dataset.beat ?? "-1");
    const step = root.dataset.step ?? "";
    if (beat >= 0) return { part: beatCode[beat] ?? step, failing: true };
    return { part: step, failing: false };
  };

  const showValues = () => {
    if (values === null || sample === undefined) return;
    const { part, failing } = where();
    const trace = failing ? sample.traceFail : sample.trace;
    const merged: Record<string, string> = {};
    for (const beat of trace) {
      if (beat.step === part) Object.assign(merged, beat.data);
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

  const mark = () => {
    if (code === null || body === null || sample === undefined) return;
    const range = file === sample.flow ? sample.steps[where().part] : undefined;
    let first: HTMLElement | undefined;
    for (const line of code.querySelectorAll<HTMLElement>(".line")) {
      const number = Number(line.dataset.line);
      const on =
        range !== undefined && number >= range.start && number <= range.end;
      line.classList.toggle("on", on);
      if (on && first === undefined) first = line;
    }
    // Brings the marked lines into view inside the code, not the page.
    if (first !== undefined) {
      body.scrollTop = Math.max(first.offsetTop - body.clientHeight / 4, 0);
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
    mark();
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
    showFile(loaded.flow);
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

  const open = (view: string) => {
    const coding = view === "code";
    root.classList.toggle("coding", coding);
    panel.hidden = !coding;
    for (const one of buttons) {
      one.setAttribute("aria-pressed", String(one.dataset.view === view));
    }
    const first = langs.find(
      (one) => one.getAttribute("aria-pressed") === "true",
    );
    if (coding && sample === undefined && first !== undefined) {
      void load(first);
    }
  };

  for (const one of buttons) {
    one.addEventListener("click", () => {
      open(one.dataset.view ?? "watch");
    });
  }
  for (const lang of langs) {
    lang.addEventListener("click", () => {
      void load(lang);
    });
  }
  // The player marks the step and the beat on the stage. The mark on the
  // code follows them.
  new MutationObserver(mark).observe(root, {
    attributes: true,
    attributeFilter: ["data-step", "data-beat"],
  });
}

for (const panel of document.querySelectorAll<HTMLElement>(
  "[data-code-view]",
)) {
  const root = panel.closest<HTMLElement>("[data-stage]");
  if (root !== null) start(root, panel);
}
