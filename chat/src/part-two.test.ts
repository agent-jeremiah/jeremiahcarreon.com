import { describe, expect, test } from "vitest";
import {
  fakeDriver,
  makeDeps,
  planCall,
  runChat,
  type PlanPart,
} from "../test-fixtures/helpers.ts";
import { CONFIG } from "./config.ts";
import type { ModelReply } from "./drivers/driver.ts";
import { recordedDriver } from "./drivers/recorded.ts";
import {
  GOT_IT,
  planDone,
  planOpening,
  TAP_NOT_TAKEN,
  TYPED_IN_RECORDED,
} from "./part-two.ts";
import { RECORDINGS } from "./recordings.ts";
import { READY_ASK } from "./reply.ts";

// Part two of the talk, the failure plan, is written by code, not by the
// model (direction/20, fix A). The question comes from the server's
// catalog, filled with the visitor's own nouns, and the count is the
// server's. A tap, and "Use the recommended answer for the rest", never
// call the model. The model is called in part two only when the visitor
// types, and its one job then is to match their words to an answer.
//
// The PM's run found the old way's fault: the recorded words played by
// turn number, and the tool calls followed the visitor's taps, so after
// two taps the chat said "complete" at 2 of 17.

type Script = Record<string, unknown>;
type Answers = NonNullable<PlanPart["answers"]>;
type Question = NonNullable<PlanPart["question"]>;

/** Each recording's first sketch: where its part two starts from. */
function sketchOf(id: string): Script {
  const recording = RECORDINGS.find((one) => one.id === id);
  for (const turn of recording?.turns ?? []) {
    for (const reply of turn.replies) {
      for (const block of reply.content) {
        if (block.type === "tool_use" && block.name === "check_scene") {
          return (block.input as { script: Script }).script;
        }
      }
    }
  }
  throw new Error(`No sketch in ${id}.`);
}

const FIRST = "We answer refund requests by hand.";
const lineOf = (lines: Record<string, unknown>[], type: string) =>
  lines.filter((line) => line.type === type).at(-1);
const words = (lines: Record<string, unknown>[]) =>
  lines
    .filter((line) => line.type === "text")
    .map((line) => line.text as string)
    .join("");

/** A part-two turn, as the page sends it: the talk so far ends with the visitor's line. */
function partTwo(
  said: string,
  script: Script,
  answers: Answers,
  more: Record<string, unknown>,
) {
  return {
    talk: [
      { role: "visitor", text: FIRST },
      { role: "chat", text: "Here is a first sketch." },
      { role: "visitor", text: said },
    ],
    script,
    answers,
    ...more,
  };
}

/** A small, fixed-seed random number source, so every run picks the same paths. */
function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A driver that fails the test if it is ever called. */
const neverCalled = () =>
  fakeDriver(() => {
    throw new Error("The model was called.");
  });

describe("a tap never calls the model", () => {
  test("an answer tapped: the Worker records it, asks the server, and says the next question itself", async () => {
    const script = sketchOf("clinic-referrals");
    const first = (await planCall("next_question", { script, answers: {} }))
      .plan;
    const question = first.question as Question;
    const choice = question.answers[0];
    if (choice === undefined) throw new Error("No answer.");
    const driver = neverCalled();
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat(
      partTwo(
        choice.label,
        script,
        {},
        {
          tap: { question: question.id, choice: choice.id },
        },
      ),
      deps,
    );
    expect(driver.sent).toHaveLength(0);
    const answers = lineOf(lines, "answers")?.answers as Answers;
    const changed = lineOf(lines, "script")?.script as Script;
    const next = (await planCall("next_question", { script: changed, answers }))
      .plan;
    expect(words(lines)).toBe(`${GOT_IT} ${(next.question as Question).text}`);
    expect(lineOf(lines, "question")?.question).toEqual(next.question);
    expect(lineOf(lines, "plan")).toMatchObject({
      answered: 1,
      total: first.total,
      complete: false,
    });
    expect(lines.at(-1)).toEqual({ type: "done" });
  });

  test("the recommended answer for the rest: the plan is complete, at N of N, and the model is never called", async () => {
    const script = sketchOf("clinic-referrals");
    const driver = neverCalled();
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat(
      partTwo(
        "Use the recommended answer for the rest.",
        script,
        {},
        {
          tap: { rest: true },
        },
      ),
      deps,
    );
    expect(driver.sent).toHaveLength(0);
    // Direction/24, fix 6: the counts, and the door to the plan.
    expect(words(lines)).toBe(
      "Your failure plan is done. 9 calls made, 18 built in.",
    );
    const plan = lineOf(lines, "plan") as {
      answered: number;
      total: number;
      complete: boolean;
      builtIn?: number;
    };
    expect(words(lines)).toBe(planDone(plan.total, plan.builtIn ?? -1));
    expect(plan.complete).toBe(true);
    expect(plan.answered).toBe(plan.total);
    expect(lineOf(lines, "question")).toBeUndefined();
  });

  test("a tap the server won't take says so, and shows the open question again", async () => {
    const script = sketchOf("clinic-referrals");
    const first = (await planCall("next_question", { script, answers: {} }))
      .plan;
    const question = first.question as Question;
    const driver = neverCalled();
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat(
      partTwo(
        "Something odd.",
        script,
        {},
        {
          tap: { question: question.id, choice: "no-such-answer" },
        },
      ),
      deps,
    );
    expect(driver.sent).toHaveLength(0);
    expect(words(lines)).toBe(TAP_NOT_TAKEN);
    expect(lineOf(lines, "question")?.question).toEqual(question);
  });
});

// Direction/20, fix C: one sheet, "Your failure plan". Its rows come with
// the plan line, and a visitor may plan in any order, or change an answer.
interface Row {
  id: string;
  trouble: string;
  question: Question & { kind?: "call" | "safeguard" };
  chosen?: { choice: string; label: string; by: string };
}
interface Sheet {
  calls: Row[];
  builtIn: { heading: string; rows: Row[] }[];
}
/** The sheet's rows from a turn's last plan line: the calls, then the built-in ones. */
const rowsOf = (lines: Record<string, unknown>[]) => {
  const sheet = lineOf(lines, "plan")?.sheet as Sheet | undefined;
  return [
    ...(sheet?.calls ?? []),
    ...(sheet?.builtIn.flatMap((one) => one.rows) ?? []),
  ];
};

/** The whole plan's rows, as next_question gives them. */
async function planRows(script: Script, answers: Answers = {}) {
  const { plan } = await planCall("next_question", { script, answers });
  return rowsOf([{ type: "plan", sheet: plan.sheet }]);
}

/** The plan's first question with two answers to choose from. */
async function withTwo(script: Script): Promise<Question> {
  const row = (await planRows(script)).find(
    (one) => one.question.answers.length >= 2,
  );
  if (row === undefined) throw new Error("No question with two answers.");
  return row.question;
}

describe("the sheet's rows", () => {
  test("come with the turn's last plan line: every question, the one tapped with its answer", async () => {
    const script = sketchOf("clinic-referrals");
    const first = (await planCall("next_question", { script, answers: {} }))
      .plan;
    const question = await withTwo(script);
    const choice = question.answers[1];
    if (choice === undefined) throw new Error("No answer.");
    const { deps } = makeDeps({ driver: neverCalled() });
    const { lines } = await runChat(
      partTwo(
        choice.label,
        script,
        {},
        {
          tap: { question: question.id, choice: choice.id },
        },
      ),
      deps,
    );
    const rows = rowsOf(lines);
    // Every row: the calls, and the safe ones built in (direction/21).
    expect(rows).toHaveLength(first.found ?? -1);
    expect(rows.find((one) => one.id === question.id)?.chosen).toEqual({
      choice: choice.id,
      label: choice.label,
      by: "visitor",
    });
    expect(
      rows.filter(
        (one) => one.chosen !== undefined && one.chosen.by !== "built-in",
      ),
    ).toHaveLength(1);
  });

  test("a tap on a later question is taken, and the chat asks the open one", async () => {
    const script = sketchOf("clinic-referrals");
    const first = (await planCall("next_question", { script, answers: {} }))
      .plan;
    // The plan's last call: a safe one is built in, never tapped.
    const later = (await planRows(script))
      .filter((one) => one.question.kind === "call")
      .at(-1);
    const choice = later?.question.answers[0];
    if (later === undefined || choice === undefined) {
      throw new Error("No later question.");
    }
    const { deps } = makeDeps({ driver: neverCalled() });
    const { lines } = await runChat(
      partTwo(
        choice.label,
        script,
        {},
        {
          tap: { question: later.id, choice: choice.id },
        },
      ),
      deps,
    );
    expect(lineOf(lines, "plan")).toMatchObject({ answered: 1 });
    const answers = lineOf(lines, "answers")?.answers as Answers;
    expect(Object.keys(answers)).toEqual([later.id]);
    // The first question is still the open one.
    expect(words(lines)).toBe(`${GOT_IT} ${(first.question as Question).text}`);
  });

  test("a tap on an answered question changes its answer, and the count stays", async () => {
    const script = sketchOf("clinic-referrals");
    const question = await withTwo(script);
    const [was, now] = question.answers;
    if (was === undefined || now === undefined) throw new Error("No answers.");
    const { deps } = makeDeps({ driver: neverCalled() });
    const one = await runChat(
      partTwo(
        was.label,
        script,
        {},
        {
          tap: { question: question.id, choice: was.id },
        },
      ),
      deps,
    );
    const two = await runChat(
      partTwo(
        now.label,
        lineOf(one.lines, "script")?.script as Script,
        lineOf(one.lines, "answers")?.answers as Answers,
        { tap: { question: question.id, choice: now.id } },
      ),
      deps,
    );
    expect(lineOf(two.lines, "plan")).toMatchObject({ answered: 1 });
    expect(
      rowsOf(two.lines).find((row) => row.id === question.id)?.chosen?.choice,
    ).toBe(now.id);
  });
});

// Direction/20: "Two hundred tap paths through each plan, picked with a
// fixed seed. On every step the words, the answers on show, and the count
// agree." And "complete" only at N of N, which is "done" now.
describe("two hundred tap paths through each plan", () => {
  test.each(["clinic-referrals", "store-orders", "office-invoices"])(
    "%s: on every step the words, the answers on show, and the count agree",
    { timeout: 180_000 },
    async (id) => {
      const start = sketchOf(id);
      const random = seeded(20_261_206);
      const opening = (
        await planCall("next_question", { script: start, answers: {} })
      ).plan;
      // A plan with no calls is complete from the start: everything in it
      // is built in (direction/21), so there is nothing to tap.
      if (opening.question === undefined) {
        expect(opening.complete).toBe(true);
        expect(opening.total).toBe(0);
        return;
      }
      // Thousands of turns from one caller: the hourly cap is not what
      // this test is about, so it is set out of the way. caps.test.ts holds it.
      const { deps } = makeDeps({
        driver: neverCalled(),
        config: { ...CONFIG, requestsPerHour: Number.MAX_SAFE_INTEGER },
      });
      for (let path = 0; path < 200; path += 1) {
        let script = start;
        let answers: Answers = {};
        let shown = opening.question;
        let given = 0;
        for (;;) {
          const rest = random() < 0.1;
          const pick =
            shown.answers[Math.floor(random() * shown.answers.length)];
          if (pick === undefined) throw new Error("No answer to pick.");
          const { lines } = await runChat(
            partTwo(
              rest ? "Use the recommended answer for the rest." : pick.label,
              script,
              answers,
              {
                tap: rest
                  ? { rest: true }
                  : { question: shown.id, choice: pick.id },
              },
            ),
            deps,
          );
          const where = `${id}, path ${String(path)}, step ${String(given)}`;
          script = lineOf(lines, "script")?.script as Script;
          answers = lineOf(lines, "answers")?.answers as Answers;
          const plan = lineOf(lines, "plan") as {
            answered: number;
            total: number;
            complete: boolean;
            builtIn?: number;
          };
          const said = words(lines);
          given = Object.keys(answers).length;
          // The count is the answers given, and the server's own total.
          expect(plan.answered, where).toBe(given);
          expect(plan.total, where).toBe(opening.total);
          // "Done" only at N of N (direction/24, fix 6, as "complete" was).
          expect(/\bdone\b/i.test(said), where).toBe(
            plan.answered === plan.total,
          );
          if (plan.complete) {
            expect(said, where).toBe(
              planDone(plan.total, opening.builtIn ?? -1),
            );
            expect(plan.builtIn, where).toBe(opening.builtIn);
            expect(lineOf(lines, "question"), where).toBeUndefined();
            break;
          }
          // The words are the server's next question, and so are the answers on show.
          const next = (await planCall("next_question", { script, answers }))
            .plan;
          const question = next.question as Question;
          expect(said, where).toBe(`${GOT_IT} ${question.text}`);
          expect(lineOf(lines, "question")?.question, where).toEqual(question);
          shown = question;
        }
      }
    },
  );
});

describe("a typed answer", () => {
  test("in recorded mode, says the preview can't read it, and keeps the question up", async () => {
    const script = sketchOf("clinic-referrals");
    const first = (await planCall("next_question", { script, answers: {} }))
      .plan;
    const question = first.question as Question;
    const { deps } = makeDeps({ driver: recordedDriver(RECORDINGS) });
    const { lines } = await runChat(
      partTwo(
        "Only the office manager may start one.",
        script,
        {},
        {
          question: question.id,
        },
      ),
      deps,
    );
    expect(words(lines)).toBe(TYPED_IN_RECORDED);
    expect(lineOf(lines, "question")?.question).toEqual(question);
    expect(lineOf(lines, "answers")).toBeUndefined();
    expect(lines.at(-1)).toEqual({ type: "done" });
  });

  test("in live mode, the model is called once, to match the words to an answer, and code carries on", async () => {
    const script = sketchOf("clinic-referrals");
    const first = (await planCall("next_question", { script, answers: {} }))
      .plan;
    const question = first.question as Question;
    const choice = question.answers[0];
    if (choice === undefined) throw new Error("No answer.");
    const matched: ModelReply = {
      content: [
        {
          type: "tool_use",
          id: "toolu_1",
          name: "answer_question",
          input: {
            question: question.id,
            choice: choice.id,
            note: "Only once, please.",
          },
        },
      ],
      stopReason: "tool_use",
      usage: {
        input_tokens: 0,
        output_tokens: 0,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      },
    };
    const driver = fakeDriver([matched]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat(
      partTwo("Only once, please.", script, {}, { question: question.id }),
      deps,
    );
    expect(driver.sent).toHaveLength(1);
    const answers = lineOf(lines, "answers")?.answers as Answers;
    expect(answers[question.id]).toEqual({
      choice: choice.id,
      by: "visitor",
      note: "Only once, please.",
    });
    const next = (
      await planCall("next_question", {
        script: lineOf(lines, "script")?.script,
        answers,
      })
    ).plan;
    expect(words(lines)).toBe(`${GOT_IT} ${(next.question as Question).text}`);
  });
});

describe("entering part two", () => {
  test("when the model calls next_question, code says the count and the first question, and the model isn't called again", async () => {
    const script = sketchOf("clinic-referrals");
    const asks: ModelReply = {
      content: [
        { type: "tool_use", id: "toolu_1", name: "next_question", input: {} },
      ],
      stopReason: "tool_use",
      usage: {
        input_tokens: 0,
        output_tokens: 0,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      },
    };
    const driver = fakeDriver([asks]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat(
      {
        talk: [
          { role: "visitor", text: FIRST },
          { role: "chat", text: `Drawn.\n\n${READY_ASK}` },
          { role: "visitor", text: "Yes, that's right." },
        ],
        script,
        answers: null,
      },
      deps,
    );
    expect(driver.sent).toHaveLength(1);
    const first = (await planCall("next_question", { script, answers: {} }))
      .plan;
    // Direction/21: the server's three counts, in code's words.
    expect(words(lines)).toBe(
      `${planOpening(first.found ?? -1, first.builtIn ?? -1, first.total)}\n\n${(first.question as Question).text}`,
    );
    expect(lineOf(lines, "question")?.question).toEqual(first.question);
    // The safe ones are drawn from the start: the script now holds each one.
    const drawn = lineOf(lines, "script")?.script as {
      troubles?: { id: string }[];
    };
    expect(drawn.troubles?.map((one) => one.id)).toEqual(
      (first.script as { troubles?: { id: string }[] }).troubles?.map(
        (one) => one.id,
      ),
    );
    expect(drawn.troubles?.length).toBe(first.builtIn);
  });

  // Direction/24, fix 6: "Your failure plan is done. 9 calls made, 18
  // built in." The PM's words, with the server's counts.
  test("the closing line says the server's counts, in the right words for one or many", () => {
    expect(planDone(9, 18)).toBe(
      "Your failure plan is done. 9 calls made, 18 built in.",
    );
    expect(planDone(1, 1)).toBe(
      "Your failure plan is done. 1 call made, 1 built in.",
    );
    expect(planDone(0, 4)).toBe("Your failure plan is done. 4 built in.");
    expect(planDone(2, 0)).toBe("Your failure plan is done. 2 calls made.");
    expect(planDone(0, 0)).toBe("Your failure plan is done.");
  });

  test("the opening says the server's counts in plain words", () => {
    expect(planOpening(18, 18, 0)).toBe(
      "I found 18 things that can go wrong with this. 18 have one safe answer, so I built those in. You can watch each one. None need your call.",
    );
    expect(planOpening(25, 16, 9)).toBe(
      "I found 25 things that can go wrong with this. 16 have one safe answer, so I built those in. You can watch each one. 9 need your call.",
    );
    expect(planOpening(3, 1, 2)).toBe(
      "I found 3 things that can go wrong with this. 1 has one safe answer, so I built it in. You can watch it. 2 need your call.",
    );
    expect(planOpening(2, 0, 1)).toBe(
      "I found 2 things that can go wrong with this. 1 needs your call.",
    );
  });
});
