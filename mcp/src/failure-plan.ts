// The failure plan for one script, from direction/16. The server decides
// what must be asked: each step of the visitor's workflow is read for what
// it is, and the catalog gives the questions that apply to it. The model
// only puts them in the visitor's words.
//
// It keeps nothing. The script and the answers ride with each call, and
// the plan is worked out from them every time. A question's id is its
// entry and the index of its step, so an answer stays with its step. If
// the step is gone, so is the answer, and the trouble it added.
//
// The plan's troubles have ids that start with fp-. The visitor's own
// troubles, from the sketch, are left as they are.

import {
  CATALOG,
  kindOf,
  ROLES,
  type Answer,
  type Entry,
  type Role,
  type TroubleBeat,
  type Where,
} from "./catalog.ts";

export interface Given {
  choice: string;
  /** Built in: a safeguard's one safe answer, given by the server itself. */
  by: "visitor" | "recommended" | "built-in";
  note?: string;
}
export type Answers = Record<string, Given>;

export interface Question {
  id: string;
  entry: Entry;
  /** The index of its step in the script's beats. */
  index: number;
  stepId: string;
  /** The station it is about, for {station}: the system it reads, or the step's own. */
  station: string;
  label: string;
  /** What the work is about, for {thing}: the script's own word, or job. */
  thing: string;
  /** Who signs, for {signer}: the signing step's role, or the person who signs. */
  signer: string;
  /** What can be busy at a way out, for {line}: the fax line, or the line out. */
  line: string;
}

interface Beat {
  id?: string;
  verb?: string;
  at?: string;
  from?: string;
  way?: string;
  signer?: string;
}
interface Member {
  id: string;
  object: string;
  label: string;
}
interface Trouble {
  id: string;
  label: string;
  from: string;
  goOn?: string;
  beats: Record<string, unknown>[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const records = <T>(value: unknown): T[] =>
  Array.isArray(value)
    ? (value.filter((one) => isRecord(one)) as unknown as T[])
    : [];

/** A label as it reads inside a sentence: at most 40 characters, cut at a word. */
function short(label: string): string {
  if (label.length <= 40) return label;
  const room = label.slice(0, 40);
  const cut = room.lastIndexOf(" ");
  return cut > 0 ? room.slice(0, cut) : room;
}

/** "a" or "an", by how the word sounds as it is spelled. */
const article = (word: string) => (/^[aeiou]/i.test(word) ? "an" : "a");

/** The words with a capital first letter, to start a sentence. */
const capital = (words: string) =>
  `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

/** Who signs, with no role given (direction/24, fix 3). */
const SIGNER = "the person who signs";

/**
 * Who signs, as it reads mid-sentence: "The doctor" is "the doctor". A
 * role that starts with a name of its own keeps its capital.
 */
const signerOf = (role: unknown): string => {
  if (typeof role !== "string" || role.trim() === "") return SIGNER;
  const trimmed = role.trim();
  return /^(The|A|An) /.test(trimmed)
    ? `${trimmed.charAt(0).toLowerCase()}${trimmed.slice(1)}`
    : trimmed;
};

/** What is busy at each way out, in the way's own words (direction/24, fix 4). */
const BUSY: Readonly<Partial<Record<string, string>>> = {
  fax: "the fax line",
  email: "the email service",
  mail: "the mail service",
};

/**
 * A catalog line with the script's own words in: {station}, the station by
 * its label, {thing}, what the work is about, {a thing}, with a or an,
 * {signer}, who signs, and {line}, what can be busy where the work goes
 * out. {Signer} and {Line} start a sentence.
 */
const fill = (
  text: string,
  question: Pick<Question, "label" | "thing" | "signer" | "line">,
) =>
  text
    .replaceAll("{station}", short(question.label))
    .replaceAll("{a thing}", `${article(question.thing)} ${question.thing}`)
    .replaceAll("{thing}", question.thing)
    .replaceAll("{Signer}", capital(question.signer))
    .replaceAll("{signer}", question.signer)
    .replaceAll("{Line}", capital(question.line))
    .replaceAll("{line}", question.line);

/**
 * An entry for a run that starts on a timer: no answer that names whoever
 * started it. If the recommended one goes, the answer marked for a timed
 * run is recommended in its place, with its own reason. An entry left with
 * one answer is a safeguard, and is built in.
 */
function forTimedRun(entry: Entry): Entry {
  const kept = entry.answers.filter((one) => one.untimed !== true);
  if (kept.length === entry.answers.length) return entry;
  const recommended = kept.some((one) => one.recommended === true);
  return {
    ...entry,
    answers: kept.map((one): Answer => {
      if (recommended || one.timed === undefined) return one;
      return { ...one, recommended: true, reason: one.timed.reason };
    }),
  };
}

/** Every question the catalog asks of this script, in the order they are asked. */
export function questionsFor(script: Record<string, unknown>): Question[] {
  const cast = records<Member>(script.cast);
  const beats = records<Beat>(script.beats);
  const roleOf = (station: string | undefined): Role | undefined => {
    const member = cast.find((one) => one.id === station);
    return member === undefined ? undefined : ROLES[member.object];
  };
  const labelOf = (station: string) =>
    cast.find((one) => one.id === station)?.label ?? station;
  // What the work is about, in the visitor's word (direction/21).
  const thing =
    typeof script.thing === "string" && script.thing.trim() !== ""
      ? script.thing.trim().toLowerCase()
      : "job";
  // Who signs: the step's own role, where it signs, or the first signing
  // step's. The step says it as a role, set by the chat (direction/24).
  const firstSigner = beats.find((one) => one.verb === "sign")?.signer;
  // What can be busy where the work goes out: the way it sends by, a way
  // out with no way named, or the system it is written to.
  const lineOf = (beat: Beat, station: string): string => {
    const busy = beat.way === undefined ? undefined : BUSY[beat.way];
    if (busy !== undefined && Object.hasOwn(BUSY, beat.way ?? "")) return busy;
    return roleOf(station) === "out"
      ? "the line out"
      : `the line to ${short(labelOf(station))}`;
  };
  const found: Question[] = [];
  // A run that starts on a timer was started by nobody (direction/28).
  const timed = typeof script.timer === "string";
  const ask = (applies: Entry["applies"], index: number, station: string) => {
    const beat = beats[index];
    if (beat?.id === undefined) return;
    for (const whole of CATALOG.filter((one) => one.applies === applies)) {
      const entry = timed ? forTimedRun(whole) : whole;
      found.push({
        id: `${entry.id}-${String(index)}`,
        entry,
        index,
        stepId: beat.id,
        station,
        label: labelOf(station),
        thing,
        signer: signerOf(beat.verb === "sign" ? beat.signer : firstSigner),
        line: lineOf(beat, station),
      });
    }
  };

  // The start's questions are about where the work comes from: the first
  // step's own station, or the one its job comes from, if that one starts it.
  const first = beats[0];
  const startAt = roleOf(first?.from) === "start" ? first?.from : first?.at;
  // Who hears when a job needs a person, and how, come first (direction/21).
  const firstAt = first?.at;
  if (firstAt !== undefined) {
    ask("run-who", 0, firstAt);
    ask("run-how", 0, firstAt);
  }
  if (startAt !== undefined) ask("start", 0, startAt);
  // A timed start, only where the script says its work starts on a timer.
  if (startAt !== undefined && typeof script.timer === "string") {
    ask("timer", 0, startAt);
  }
  const readFrom = new Set<string>();
  const agents = new Set<string>();
  let signed = false;
  let outs = 0;
  let firstRead: number | undefined;
  for (const [index, beat] of beats.entries()) {
    if (index === 0 || beat.at === undefined) continue;
    // A step reads a system when the job comes from one, or a system gives it back.
    const system =
      roleOf(beat.from) === "system"
        ? beat.from
        : beat.verb === "produce" && roleOf(beat.at) === "system"
          ? beat.at
          : undefined;
    if (system !== undefined && !readFrom.has(system)) {
      readFrom.add(system);
      firstRead ??= index;
      ask("read", index, system);
    }
    if (roleOf(beat.at) === "agent" && !agents.has(beat.at)) {
      agents.add(beat.at);
      ask("agent", index, beat.at);
    }
    if (beat.verb === "sign") {
      ask("sign", index, beat.at);
      signed = true;
    }
    // A step sends something out, or writes to a system no later step reads.
    const readLater = beats
      .slice(index + 1)
      .some((later) => later.from === beat.at);
    const out =
      beat.verb === "send" ||
      beat.verb === "broadcast" ||
      roleOf(beat.at) === "out" ||
      (beat.verb === "deliver" && roleOf(beat.at) === "system" && !readLater);
    if (out) {
      outs += 1;
      if (signed) ask("out-signed", index, beat.at);
      ask("out", index, beat.at);
      // Half done, only where the work goes out to a second place.
      if (outs === 2) ask("out-second", index, beat.at);
    }
  }
  const stuck = firstRead ?? (beats.length > 1 ? 1 : 0);
  const stuckAt = beats[stuck]?.at;
  if (stuckAt !== undefined) ask("run-stuck", stuck, stuckAt);
  const last = beats.length - 1;
  const lastAt = beats[last]?.at;
  if (lastAt !== undefined) ask("run-record", last, lastAt);

  // Step by step, each step's questions in the catalog's order, and the
  // two about the whole run last.
  const order = (one: Question) =>
    one.entry.applies === "run-who"
      ? -2
      : one.entry.applies === "run-how"
        ? -1
        : one.entry.applies.startsWith("run-")
          ? 1_000 + CATALOG.indexOf(one.entry)
          : one.index;
  return found
    .map((one, at) => ({ one, at }))
    .sort(
      (a, b) =>
        order(a.one) - order(b.one) ||
        CATALOG.indexOf(a.one.entry) - CATALOG.indexOf(b.one.entry) ||
        a.at - b.at,
    )
    .map(({ one }) => one);
}

/** The answers that still fit the plan: a known question and one of its answers. */
export function keptAnswers(
  questions: readonly Question[],
  answers: Answers,
): Answers {
  return Object.fromEntries(
    questions.flatMap((question) => {
      const given = answers[question.id];
      if (given === undefined) return [];
      return question.entry.answers.some((one) => one.id === given.choice)
        ? [[question.id, given]]
        : [];
    }),
  );
}

/** The trouble one answer adds, for its question in this script. */
/** Who hears, as the plan's first call says, for "a person" in a caption. */
const PERSON: Readonly<Record<string, string>> = {
  "in-charge": "the person in charge",
  starter: "the person who started it",
};

/** The role the visitor chose to hear, or a person, if they haven't yet. */
export function personOf(
  questions: readonly Question[],
  answers: Answers,
): string {
  const who = questions.find((one) => one.entry.applies === "run-who");
  const chosen = who === undefined ? undefined : answers[who.id]?.choice;
  return (chosen === undefined ? undefined : PERSON[chosen]) ?? "a person";
}

/** A caption with "a person" as the role chosen. */
const named = (caption: string, person: string) =>
  caption
    .replaceAll(/\ba person\b/g, person)
    .replaceAll(
      /\bA person\b/g,
      `${person.charAt(0).toUpperCase()}${person.slice(1)}`,
    );

function troubleFor(
  question: Question,
  answer: Answer,
  script: Record<string, unknown>,
  person = "a person",
): Trouble {
  const cast = records<Member>(script.cast);
  const beats = records<Beat>(script.beats);
  const step = beats[question.index];
  const agent =
    cast.find((one) => ROLES[one.object] === "agent")?.id ??
    step?.at ??
    question.station;
  const where = (one: Where): string => {
    switch (one) {
      case "step":
        return step?.at ?? question.station;
      case "system":
        return question.station;
      case "agent":
        return agent;
      case "first":
        return cast[0]?.id ?? question.station;
    }
  };
  const beatOf = (one: TroubleBeat): Record<string, unknown> => ({
    caption: named(fill(one.caption, question), person),
    verb: one.verb,
    at: where(one.at),
    ...(one.from === undefined ? {} : { from: where(one.from) }),
    ...(one.again === undefined ? {} : { again: true }),
    ...(one.twice === undefined ? {} : { twice: true }),
    ...(one.tape === undefined
      ? {}
      : { tape: one.tape.map((line) => named(fill(line, question), person)) }),
  });
  const next = beats[question.index + 1]?.id;
  const goOn =
    answer.ends === "same"
      ? question.stepId
      : answer.ends === "next"
        ? next
        : undefined;
  return {
    id: `fp-${question.id}`,
    label: fill(question.entry.label, question).slice(0, 60),
    from: question.stepId,
    ...(goOn === undefined ? {} : { goOn }),
    beats: answer.trouble.map(beatOf),
  };
}

/** A question's kind, from its entry: a safeguard or a call. */
export const isCall = (question: Question) => kindOf(question.entry) === "call";

/**
 * The answers with every safeguard's one safe answer filled in, built in,
 * where the visitor gave none of their own.
 */
export function withBuiltIns(
  questions: readonly Question[],
  answers: Answers,
): Answers {
  const all: Answers = { ...answers };
  for (const question of questions) {
    if (isCall(question) || question.id in all) continue;
    const safe = recommendedOf(question);
    if (safe !== undefined)
      all[question.id] = { choice: safe.id, by: "built-in" };
  }
  return all;
}

/** The plan's counts: everything found, the built-in ones, and the calls. */
export function planCounts(questions: readonly Question[], answers: Answers) {
  const calls = questions.filter(isCall);
  const answered = calls.filter((one) => one.id in answers).length;
  return {
    found: questions.length,
    builtIn: questions.length - calls.length,
    total: calls.length,
    answered,
    complete: answered === calls.length,
    open: calls.find((one) => !(one.id in answers)),
  };
}

/**
 * The script with the plan's troubles made from the answers: the visitor's
 * own troubles first, then one for each answer, in the plan's order.
 */
export function withPlan(
  script: Record<string, unknown>,
  questions: readonly Question[],
  answers: Answers,
): Record<string, unknown> {
  const own = records<Trouble>(script.troubles).filter(
    (one) => typeof one.id !== "string" || !one.id.startsWith("fp-"),
  );
  const all = withBuiltIns(questions, answers);
  const person = personOf(questions, all);
  const planned = questions.flatMap((question) => {
    const given = all[question.id];
    const answer = question.entry.answers.find(
      (one) => one.id === given?.choice,
    );
    return answer === undefined
      ? []
      : [troubleFor(question, answer, script, person)];
  });
  const troubles = [...own, ...planned];
  const changed: Record<string, unknown> = { ...script };
  if (troubles.length === 0) delete changed.troubles;
  else changed.troubles = troubles;
  return changed;
}

/**
 * The script less any of the plan's troubles that name a step it no longer
 * has. A change may take out a step that a plan's trouble starts from. The
 * plan's own troubles go with it. The visitor's own troubles are never
 * touched here.
 */
export function pruned(
  script: Record<string, unknown>,
): Record<string, unknown> {
  if (!Array.isArray(script.troubles)) return script;
  const steps = new Set(records<Beat>(script.beats).map((one) => one.id));
  const troubles = (script.troubles as unknown[]).filter((one) => {
    if (
      !isRecord(one) ||
      typeof one.id !== "string" ||
      !one.id.startsWith("fp-")
    ) {
      return true;
    }
    const goOn = one.goOn;
    return (
      steps.has(one.from as string) &&
      (goOn === undefined || steps.has(goOn as string))
    );
  });
  const changed: Record<string, unknown> = { ...script };
  if (troubles.length === 0) delete changed.troubles;
  else changed.troubles = troubles;
  return changed;
}

/** The question as the model and the page read it, with {station} filled. */
export function asked(question: Question) {
  return {
    id: question.id,
    step: question.stepId,
    text: fill(question.entry.question, question),
    kind: kindOf(question.entry),
    answers: question.entry.answers.map((one) => ({
      id: one.id,
      label: fill(one.label, question),
      ...(one.recommended === true ? { recommended: true } : {}),
      ...(one.reason === undefined ? {} : { reason: one.reason }),
    })),
  };
}

/** The recommended answer of a question. */
export const recommendedOf = (question: Question): Answer | undefined =>
  question.entry.answers.find((one) => one.recommended === true);

/** Where a question's trouble happens, as the sheet groups it. */
function headingOf(question: Question): string {
  switch (question.entry.applies) {
    case "start":
    case "timer":
      return "At the start";
    case "read":
      return `At ${question.label}`;
    case "agent":
      return "The agent";
    case "sign":
      return "Signing";
    case "out":
    case "out-signed":
    case "out-second":
      return "Sending";
    case "run-who":
    case "run-how":
    case "run-stuck":
    case "run-record":
      return "The whole run";
  }
}

/** A row of the sheet: the trouble, its question, and the answer, if any. */
export interface PlanRow {
  id: string;
  trouble: string;
  question: ReturnType<typeof asked>;
  chosen?: { choice: string; label: string; by: Given["by"] };
}

/**
 * The whole plan, for the page's sheet "Your failure plan" (direction/20,
 * fix C, and direction/21). Two parts: the calls, in the order they are
 * asked, and the built-in ones, grouped by where they happen. A typed
 * answer shows the catalog answer it matched. The visitor's own words stay
 * in the talk (direction/22).
 */
export function planSheet(questions: readonly Question[], answers: Answers) {
  const all = withBuiltIns(questions, answers);
  const rowOf = (question: Question): PlanRow => {
    const given = all[question.id];
    const answer = question.entry.answers.find(
      (one) => one.id === given?.choice,
    );
    return {
      id: question.id,
      trouble: fill(question.entry.label, question).slice(0, 60),
      question: asked(question),
      ...(given === undefined || answer === undefined
        ? {}
        : {
            chosen: {
              choice: answer.id,
              label: fill(answer.label, question),
              by: given.by,
            },
          }),
    };
  };
  const builtIn: { heading: string; rows: PlanRow[] }[] = [];
  for (const question of questions.filter((one) => !isCall(one))) {
    const heading = headingOf(question);
    let group = builtIn.find((one) => one.heading === heading);
    if (group === undefined) {
      group = { heading, rows: [] };
      builtIn.push(group);
    }
    group.rows.push(rowOf(question));
  }
  // The whole run's group comes last, even when who hears is built in, as
  // it is for a run that starts on a timer (direction/28).
  const whole = builtIn.findIndex((one) => one.heading === "The whole run");
  const [last] = whole === -1 ? [] : builtIn.splice(whole, 1);
  if (last !== undefined) builtIn.push(last);
  return { calls: questions.filter(isCall).map(rowOf), builtIn };
}
