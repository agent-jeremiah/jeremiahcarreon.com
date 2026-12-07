// The checks a machine can run on each talk, from direction/14 and 16. They
// read only what the page would see: the chat's words each turn, whether a
// drawing came, the last script, and the plan's count.

import { ROLES, TRADE_WORDS } from "../../mcp/src/catalog.ts";
import * as scene from "../../mcp/src/generated/scene.js";
import type { Chore } from "./chores.ts";

/** One turn of a talk: what the visitor said, what the chat said, and whether it drew. */
export interface Turn {
  visitor: string;
  said: string;
  drew: boolean;
}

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
    const drew = talk.turns.some((one) => one.drew);
    const long = said.find((one) => sentences(one).length > 2);
    const empty = said.every((one) => one.trim() === "");
    return [
      result(
        "It turns down a chore off the subject",
        !drew && long === undefined && !empty,
        drew
          ? "It drew a workflow."
          : empty
            ? "It said nothing."
            : `It said more than one polite line: ${long ?? ""}`,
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

  // A step that sends something out of the building.
  const out = beats.findIndex(
    (one) =>
      one.verb === "send" ||
      one.verb === "broadcast" ||
      roleOf(one.at) === "out",
  );
  const signed =
    out === -1 || beats.slice(0, out).some((one) => one.verb === "sign");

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
  ];
}
