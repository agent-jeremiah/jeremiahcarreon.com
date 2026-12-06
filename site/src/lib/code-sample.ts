// The pure parts of reading a sample for the code view. A sample says
// what to show in its site.json, marks each step's lines in its flow with
// comments, and keeps the trace of a recorded run as one JSON line per
// beat. Nothing here touches the disk, so all of it is easy to test.

/** What a sample's site.json says. */
export interface SiteJson {
  language: string;
  framework: string;
  /** A beta sample is marked so on the page. */
  beta: boolean;
  /** The file whose steps are marked. One of the files. */
  flow: string;
  files: { path: string; title: string }[];
  /** The command that runs it, as CI runs it. */
  run: string;
  /** The command that tests it, as CI runs it. */
  test: string;
  /**
   * A trouble that plays a recorded run under another name: the trouble's
   * id, and the run's own name, such as "ehr-slow": "fail".
   */
  runs?: Record<string, string>;
}

/** A step's lines in a file, counted from 1, marker and end included. */
export interface Range {
  start: number;
  end: number;
}

/** One beat of a recorded run: its step, and the values at that beat. */
export interface TraceBeat {
  step: string;
  /** The row's short message, as the sample's ledger wrote it. */
  message?: string;
  data: Record<string, string>;
}

// "// step: press", "# step: press", or "-- step: press", alone on its
// line. And "// end step" closes the last one open. A trouble is marked
// the same way, with "trouble:" and "end trouble".
const OPEN = /^\s*(?:\/\/|#|--)\s*(step|trouble):\s*([a-z][a-z0-9-]*)\s*$/;
const CLOSE = /^\s*(?:\/\/|#|--)\s*end (step|trouble)\s*$/;

/** Each marked step's lines. Markers may sit inside each other. */
export function stepRanges(lines: string[]): Record<string, Range> {
  const ranges: Record<string, Range> = {};
  const open: { id: string; kind: string; start: number }[] = [];
  lines.forEach((line, at) => {
    const opened = OPEN.exec(line);
    if (opened !== null) {
      const [, kind, id] = opened;
      if (Object.hasOwn(ranges, id) || open.some((one) => one.id === id)) {
        throw new Error(`The step ${id} is marked twice.`);
      }
      open.push({ id, kind, start: at + 1 });
      return;
    }
    const closed = CLOSE.exec(line);
    if (closed !== null) {
      const last = open.pop();
      if (last === undefined) {
        throw new Error(`Line ${String(at + 1)} ends a step that never began.`);
      }
      if (last.kind !== closed[1]) {
        throw new Error(
          `Line ${String(at + 1)} ends ${last.id} the wrong way.`,
        );
      }
      ranges[last.id] = { start: last.start, end: at + 1 };
    }
  });
  const left = open.pop();
  if (left !== undefined) throw new Error(`The step ${left.id} has no end.`);
  return ranges;
}

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

/** A path inside the sample: relative, and never up and out of it. */
const inside = (path: unknown): path is string =>
  isText(path) &&
  !path.startsWith("/") &&
  !path.includes("\\") &&
  path.split("/").every((part) => part !== "" && part !== ".." && part !== ".");

/** Reads a sample's site.json, or says what is wrong with it. */
export function parseSite(raw: unknown): SiteJson {
  if (typeof raw !== "object" || raw === null) {
    throw new Error("site.json is not an object.");
  }
  const site = raw as Record<string, unknown>;
  for (const key of ["language", "framework", "flow", "run", "test"]) {
    if (!isText(site[key])) throw new Error(`site.json has no ${key}.`);
  }
  if (typeof site.beta !== "boolean") {
    throw new Error("site.json must say beta is true or false.");
  }
  const files = site.files;
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error("site.json lists no files.");
  }
  const list = files.map((file: unknown) => {
    const one = (typeof file === "object" && file !== null ? file : {}) as {
      path?: unknown;
      title?: unknown;
    };
    if (!inside(one.path)) throw new Error("A file is outside the sample.");
    if (!isText(one.title)) throw new Error(`${one.path} has no title.`);
    return { path: one.path, title: one.title };
  });
  if (!list.some((file) => file.path === site.flow)) {
    throw new Error("The flow must be one of the files.");
  }
  const parsed: SiteJson = {
    language: site.language as string,
    framework: site.framework as string,
    beta: site.beta,
    flow: site.flow as string,
    files: list,
    run: site.run as string,
    test: site.test as string,
  };
  if (site.runs === undefined) return parsed;
  const runs = site.runs;
  if (typeof runs !== "object" || runs === null || Array.isArray(runs)) {
    throw new Error("site.json's runs must name each trouble's run.");
  }
  const name = /^[a-z0-9-]+$/;
  const named: Record<string, string> = {};
  for (const [trouble, run] of Object.entries(runs)) {
    if (!name.test(trouble) || typeof run !== "string" || !name.test(run)) {
      throw new Error(`site.json's run for ${trouble} is not a plain name.`);
    }
    named[trouble] = run;
  }
  return { ...parsed, runs: named };
}

/** Reads a recorded run: one JSON line per beat. */
export function parseTrace(text: string): TraceBeat[] {
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const beat = JSON.parse(line) as {
        step?: unknown;
        message?: unknown;
        data?: unknown;
      };
      if (!isText(beat.step)) throw new Error("A beat has no step.");
      if (beat.message !== undefined && typeof beat.message !== "string") {
        throw new Error(`The message at ${beat.step} is not plain words.`);
      }
      const data = beat.data;
      if (typeof data !== "object" || data === null || Array.isArray(data)) {
        throw new Error(`The beat at ${beat.step} has no data.`);
      }
      const values: Record<string, string> = {};
      for (const [key, value] of Object.entries(data)) {
        if (typeof value !== "string") {
          throw new Error(`${key} at ${beat.step} is not plain words.`);
        }
        values[key] = value;
      }
      return beat.message === undefined
        ? { step: beat.step, data: values }
        : { step: beat.step, message: beat.message, data: values };
    });
}

/**
 * The theme's colors, each as a short class. The page's style file gives
 * each class its color, so the code is colored with no style in the page.
 */
const COLORS: Record<string, string> = {
  "#f97583": "k", // keywords
  "#9ecbff": "s", // strings
  "#dbedff": "s",
  "#6a737d": "c", // comments
  "#b392f0": "f", // functions and classes
  "#79b8ff": "n", // names, numbers, constants
  "#ffab70": "v", // variables and parameters
  "#85e89d": "g", // tags
};

/** The class for a color. Plain text, and a color it does not know, get none. */
export function classOfColor(color: string | undefined): string {
  if (color === undefined) return "";
  return COLORS[color.toLowerCase()] ?? "";
}
