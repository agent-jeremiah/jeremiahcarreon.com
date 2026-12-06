// A run of the prior authorization demo after the first: from a named
// step, with an optional note. The demo is scripted. No model reads the
// note. A simple rule looks for a field's name in it, as a whole word,
// and that field is set aside in the new letter.

import { demo, picked, type Step } from "./prior-auth-demo";

/** The longest note a visitor can add, in characters. */
export const NOTE_LIMIT = 140;

// The words that name each picked field in a note.
const NAMES: Record<string, string[]> = {
  name: ["name"],
  birthDate: ["birth", "dob"],
  memberId: ["member"],
  payer: ["plan", "payer", "insurance"],
  diagnosis: ["diagnosis", "condition"],
  medication: ["medication", "drug"],
  history: ["tried", "history"],
};

export interface DraftLine {
  key: string;
  label: string;
  value: string;
  /** True when the note named this field. */
  setAside: boolean;
}

export interface Run {
  steps: Step[];
  note: string;
  setAside: string[];
  lines: DraftLine[];
}

/** The note as it is kept: one line of plain text, no longer than the limit. */
function clean(note: string): string {
  return note.replace(/\s+/g, " ").trim().slice(0, NOTE_LIMIT);
}

/** The words of a note, in small letters. */
const wordsOf = (note: string) =>
  new Set(note.toLowerCase().split(/[^a-z0-9]+/));

/** What a run from this step, with this note, does. */
export function planRun(from: string, note: string): Run {
  const at = demo.steps.findIndex((step) => step.id === from);
  const kept = clean(note);
  const words = wordsOf(kept);
  const setAside = picked
    .filter((field) => (NAMES[field.key] ?? []).some((name) => words.has(name)))
    .map((field) => field.key);
  return {
    steps: demo.steps.slice(Math.max(at, 0)),
    note: kept,
    setAside,
    lines: picked.map((field) => ({
      key: field.key,
      label: field.label,
      value: field.value,
      setAside: setAside.includes(field.key),
    })),
  };
}
