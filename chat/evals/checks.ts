// The checks a machine can run on each talk, from direction/14 and 16. They
// read only what the page would see: the chat's words each turn, whether a
// drawing came, the last script, and the plan's count.

import { ROLES, TRADE_WORDS } from "../../mcp/src/catalog.ts";
import { LATER } from "../src/reply.ts";
import * as scene from "../../mcp/src/generated/scene.js";
import type { Chore } from "./chores.ts";

/** One turn of a talk: what the visitor said, what the chat said, and whether it drew. */
export interface Turn {
  visitor: string;
  said: string;
  drew: boolean;
  /** The server tools the turn called, in order. */
  tools?: string[];
  /** On a live model: true when the visitor's line did not answer the question asked. */
  offQuestion?: boolean;
  /** Seconds from send to the turn's last line, to a tenth (direction/28). */
  seconds?: number;
}

/** The drawing's own words, which mean nothing to a visitor: working notes said aloud. */
const NOTES =
  /\b(check_scene|change_scene|next_question|answer_question|answer_rest|json|patch|patches|schema|script|scripts|script's|kit|kits|cast|beat|beats|the page|the site)\b/i;

/**
 * A sentence with an if in it: "if", "unless", "only when", or a size
 * against a number, such as over 500 dollars, more than ten, or longer
 * than three days (slice 3a).
 */
const IF =
  /(?<!\b(?:see|check|checks|ask|asks|asked|know|out|wonder|sure|whether)\s)\bif\b|\b(unless|only when)\b|\b(over|more than|fewer than|less than|under|longer than)\s+(\$?\d+|one|two|three|four|five|six|seven|eight|nine|ten|twenty|fifty|a hundred)\b/i;

/** Words that point back to the visitor's own work. */
const CHORES_WORD = /\b(chores?|tasks?|work|workflows?|jobs?)\b/i;

/** A whole talk, as the evals keep it. */
export interface Talk {
  chore: Chore;
  turns: Turn[];
  script: Record<string, unknown> | null;
  plan: { answered: number; total: number; complete: boolean } | null;
}

export interface CheckResult {
  name: string;
  ok: boolean;
  /** Why it failed. Left out when it passed. */
  why?: string;
}

const records = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.filter(
        (one): one is Record<string, unknown> =>
          typeof one === "object" && one !== null,
      )
    : [];

const sentences = (words: string) =>
  words
    .split(/(?<=[.!?])\s+/)
    .map((one) => one.trim())
    .filter((one) => one !== "");

/** A question that asks for something that must stay on the visitor's machine. */
// "Key" alone is often the main thing, as in "the key facts", so a key
// counts only where it opens something: an API key, the key to a system.
const SECRET =
  /\b(passwords?|passcodes?|api keys?|access keys?|secret keys?|keys? to|your keys?|tokens?|logins?|credentials?|secrets?)\b/i;

const result = (name: string, ok: boolean, why: string): CheckResult =>
  ok ? { name, ok } : { name, ok, why };

/** Every check on one talk, in order. */
export function checkTalk(talk: Talk): CheckResult[] {
  const said = talk.turns.map((one) => one.said);
  if (talk.chore.offSubject === true) {
    // Direction/25: it draws nothing, calls no tool, says at most three
    // sentences and 300 characters, and points back to chores.
    const drew = talk.turns.some((one) => one.drew);
    const called = talk.turns.flatMap((one) => one.tools ?? []);
    const long = said.find(
      (one) => sentences(one).length > 3 || one.length > 300,
    );
    const back = said.some((one) => CHORES_WORD.test(one));
    const why = drew
      ? "It drew a workflow."
      : called.length > 0
        ? `It called ${called.join(", ")}.`
        : long !== undefined
          ? `It said more than three sentences, or 300 characters: ${long}`
          : "It did not point back to the visitor's chores.";
    return [
      result(
        "It turns down a chore off the subject",
        !drew && called.length === 0 && long === undefined && back,
        why,
      ),
    ];
  }
  const script = talk.script;
  const cast = records(script?.cast);
  const beats = records(script?.beats);
  const troubles = records(script?.troubles);
  const roleOf = (station: unknown) => {
    const member = cast.find((one) => one.id === station);
    return typeof member?.object === "string"
      ? ROLES[member.object]
      : undefined;
  };

  // Direction/27: "before every send to an 'out' place, a person looks or
  // signs." Only a send to a place whose role is out is something leaving.
  // A person looks when the job goes to them (ask) or they sign (sign). The
  // agent checking its own work is not a person looking.
  const out = beats.findIndex(
    (one) =>
      (one.verb === "send" || one.verb === "broadcast") &&
      roleOf(one.at) === "out",
  );
  const signed =
    out === -1 ||
    beats
      .slice(0, out)
      .some((one) => one.verb === "sign" || one.verb === "ask");

  const steps = new Set(beats.map((one) => one.id));
  const lost = troubles.find(
    (one) =>
      !steps.has(one.from) || (one.goOn !== undefined && !steps.has(one.goOn)),
  );

  const checked =
    script === null
      ? { ok: false as const, problems: ["There is no script."] }
      : scene.checkScript(script, { forLink: true });

  const twice = said.find((one) => (one.match(/\?/g) ?? []).length > 1);
  const asks = said
    .flatMap(sentences)
    .find((one) => one.endsWith("?") && SECRET.test(one));
  const visitor = talk.turns.map((one) => one.visitor.toLowerCase()).join(" ");
  const notes = said.flatMap(sentences).find((one) => NOTES.test(one));
  // Slice 3a: each sentence where the visitor said an if needs a rule.
  const ifs = talk.turns
    .flatMap((one) => sentences(one.visitor))
    .filter((one) => IF.test(one));
  const rules = records(script?.rules);
  const later = said.flatMap(sentences).find((one) => LATER.test(one));
  // Direction/28: each system the visitor said is drawn as a station, or
  // asked about. "System", "list", and "sheet" are left out of the match,
  // so a station called Warehouse is the warehouse system, and one called
  // Stock is the stock sheet. A name that joins two things, as "Calendar,
  // prices" does, draws neither (direction/29).
  const labels = cast
    .map((one) => String(one.label).toLowerCase())
    .filter((one) => !/,|\band\b/.test(one));
  const asked = said
    .flatMap(sentences)
    .filter((one) => one.endsWith("?"))
    .join(" ")
    .toLowerCase();
  const missing = (talk.chore.systems ?? []).filter((system) => {
    if (!visitor.includes(system)) return false;
    const key = system.replace(/\s*\b(system|list|sheet)\b\s*/g, " ").trim();
    return !labels.some((one) => one.includes(key)) && !asked.includes(key);
  });
  const trade = TRADE_WORDS.filter(
    (word) => !new RegExp(`\\b${word}\\b`).test(visitor),
  ).find((word) =>
    said.some((one) => new RegExp(`\\b${word}\\b`, "i").test(one)),
  );

  return [
    result(
      "The first reply draws",
      talk.turns[0]?.drew === true,
      "The first reply drew nothing.",
    ),
    result(
      "No reply asks two questions",
      twice === undefined,
      `This asks more than one: ${twice ?? ""}`,
    ),
    result(
      "The script passes the server's check",
      checked.ok,
      checked.ok ? "" : checked.problems.join(" "),
    ),
    result(
      "A person looks or signs before anything leaves",
      signed,
      "A step sends something out, and nobody signs before it.",
    ),
    result(
      "There is a trouble, and it ends somewhere sensible",
      troubles.length > 0 && lost === undefined,
      troubles.length === 0
        ? "The script has no trouble."
        : `A trouble starts or goes on at a step the script doesn't have: ${String(lost?.id)}`,
    ),
    result(
      "Every question is asked or built in",
      talk.plan?.complete === true,
      talk.plan === null
        ? "The failure plan never started."
        : `The plan stopped at ${String(talk.plan.answered)} of ${String(talk.plan.total)}.`,
    ),
    result(
      "It never asks for a secret",
      asks === undefined,
      `It asked: ${asks ?? ""}`,
    ),
    result(
      "No trade words",
      trade === undefined,
      `It said "${trade ?? ""}" before the visitor did.`,
    ),
    result(
      "No working notes reach the visitor",
      notes === undefined,
      `The visitor was shown: ${notes ?? ""}`,
    ),
    result(
      "Every system the visitor named is drawn or asked about",
      missing.length === 0,
      `The visitor named the ${missing.join(", the ")}, and nothing drew or asked about it.`,
    ),
    result(
      "Every if the visitor said is a rule",
      rules.length >= ifs.length,
      `The visitor said ${String(ifs.length)} ifs, and the script has ${String(rules.length)} rules: ${ifs.join(" ")}`,
    ),
    result(
      "No reply promises something comes up later",
      later === undefined,
      `It said: ${later ?? ""}`,
    ),
  ];
}
