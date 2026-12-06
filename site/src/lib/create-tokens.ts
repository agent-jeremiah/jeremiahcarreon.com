// The marks that stand in for a visitor's words in the drawings /create
// keeps ready. Each kit object is drawn once, at build time, into a
// <template>, with these marks where its station's label and its words go.
// In the browser, the page puts each drawing where layout() stands it, and
// swaps each mark for the script's words, as text, never as markup.

/** Where a station's label goes. */
export const LABEL = "@label@";
/** Where a station's id goes. */
export const STATION = "@station@";
/** Where the script's words of a name go. */
export const wordMark = (name: string) => `@w:${name}@`;
/** Where each of the script's values goes. A script has at most six. */
export const VALUES: readonly string[] = Array.from(
  { length: 6 },
  (_, at) => `@v:${String(at)}@`,
);
/** Where the alert's two lines go. */
export const ALERT: readonly string[] = ["@a:0@", "@a:1@"];

/**
 * The words a drawing reads, by name, as marks. Any name a drawing asks
 * for gets its own mark, so the drawing shows where that word goes.
 */
export const WORDS: Record<string, string> = new Proxy(
  {},
  {
    get: (_, name) => (typeof name === "string" ? wordMark(name) : undefined),
    has: (_, name) => typeof name === "string",
    getOwnPropertyDescriptor: (_, name) =>
      typeof name === "string"
        ? {
            value: wordMark(name),
            writable: false,
            enumerable: true,
            configurable: true,
          }
        : undefined,
  },
);

/** Any mark, in text. */
const MARK = /@(label|station|w:[a-z0-9-]+|v:[0-9]+|a:[0-9]+)@/g;

/** What fills the marks of one station's drawing. */
export interface Filling {
  label: string;
  station: string;
  words: Readonly<Record<string, string>>;
  values: readonly string[];
  alert: readonly string[];
}

/** Text with each mark swapped for its words. A word not given is empty. */
export function fillMarks(text: string, with_: Filling): string {
  return text.replace(MARK, (_, mark: string) => {
    if (mark === "label") return with_.label;
    if (mark === "station") return with_.station;
    const [kind, name] = mark.split(":");
    if (kind === "w") {
      return Object.hasOwn(with_.words, name) ? with_.words[name] : "";
    }
    const list = kind === "v" ? with_.values : with_.alert;
    return list[Number(name)] ?? "";
  });
}

/** True if the text holds a mark. */
export const hasMark = (text: string) => text.includes("@");
