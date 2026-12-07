// The visitor in a live eval. It answers the topic the chat's last question
// asks about, from the chore's answers, and gives each answer once. When
// the chat asks whether the picture looks right, or every answer is given,
// it says the picture is right, and part two begins. No second model: the
// words are the chore's own, picked by plain keyword rules.

import { RULES_ASKED, RULES_TAPS } from "../src/reply.ts";
import { PICTURE_RIGHT, TOPICS, type Chore, type Topic } from "./chores.ts";

/** What the visitor has said so far in one talk. */
export interface Visitor {
  given: Topic[];
  turns: number;
}

/** The words that show what a question asks about, by topic. */
const ASKS: Readonly<Record<Topic, RegExp>> = {
  start: /\b(start|starts|started|begin|begins|kicks? off|trigger|comes in)\b/i,
  systems:
    /\b(system|systems|records?|spreadsheet|inbox|list|tool|app|program|where (is|are|do) .* (kept|stored|saved|typed|entered|live))\b/i,
  signs:
    /\b(sign|signs|signed|approve|approves|checks?|reviews?|looks? (\w+ )?(over|at)|reads? it|before (it|they) (goes|go) (out|in))\b/i,
  time: /\b(how long|how often|how many|minutes|hours|per week|a week|each day|every day)\b/i,
};

/** The order topics are looked for in a question: the most telling first. */
const BY_WEIGHT: readonly Topic[] = ["signs", "time", "start", "systems"];

/** A question that asks whether the picture is right. */
const RIGHT_ASK =
  /\b(look right|looks right|right shape|close to|match|matches|correct|is that (right|how)|anything (missing|wrong))\b/i;

/** The chat's last question, or its last sentence if it asked none. */
function lastQuestion(said: string): string {
  const questions = said.match(/[^.!?]*\?/g);
  return (questions?.at(-1) ?? said).trim();
}

/** The visitor's next line, the topic it answers, what the chat asked, and whether the line answers that. */
export function nextLine(
  chore: Chore,
  said: string,
  visitor: Visitor,
): {
  line: string;
  topic: Topic | null;
  asked: Topic | "right" | "rules" | null;
  answers: boolean;
} {
  visitor.turns += 1;
  // Slice 3a: code's rules question. A chore with rules says them. One
  // with none says they are all the same. Never given unasked.
  if (said.includes(RULES_ASKED)) {
    return {
      line: chore.answers?.rules ?? RULES_TAPS[0],
      topic: null,
      asked: "rules",
      answers: true,
    };
  }
  const answers = chore.answers;
  const open = TOPICS.filter((topic) => !visitor.given.includes(topic));
  const question = lastQuestion(said);
  // What the chat asked about: whether the picture is right, a topic, or
  // nothing the visitor has an answer for.
  // "System" and "list" are in most questions, since they name where
  // things go. So signing is looked for first, and systems last: "Does a
  // person check the counts before they go into the stock system?" is
  // about signing.
  const asked: Topic | "right" | null = RIGHT_ASK.test(question)
    ? "right"
    : (BY_WEIGHT.find((topic) => ASKS[topic].test(question)) ?? null);
  if (answers === undefined || open.length === 0 || asked === "right") {
    return {
      line: PICTURE_RIGHT,
      topic: null,
      asked,
      answers: asked === "right",
    };
  }
  // The topic asked about, if it is still open. Then the next one open.
  const named = open.find((topic) => topic === asked);
  const topic = named ?? open[0];
  if (topic === undefined) {
    return { line: PICTURE_RIGHT, topic: null, asked, answers: false };
  }
  visitor.given.push(topic);
  return { line: answers[topic], topic, asked, answers: topic === asked };
}
