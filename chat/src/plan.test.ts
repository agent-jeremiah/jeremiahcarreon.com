import { describe, expect, test } from "vitest";
import {
  calls,
  example,
  fakeDriver,
  makeDeps,
  planCall,
  runChat,
  says,
  talk,
  use,
  type PlanPart,
} from "../test-fixtures/helpers.ts";
import { recordedDriver, type Recording } from "./drivers/recorded.ts";
import { RECORDINGS } from "./recordings.ts";
import { GOT_IT, planDone, planOpening, TAP_NOT_TAKEN } from "./part-two.ts";
import { READY_ASK } from "./reply.ts";
import { NOTHING_DRAWN } from "./turn.ts";

// Part two of the talk: the failure plan (direction/16, the slice 1b
// contract). The questions and their answers come from the real MCP server,
// in process, over the real protocol. Each test asks the server itself
// what it should say, so none of them guesses the catalog.

const FIRST = "We answer refund requests by hand.";
const RIGHT = "Yes, the picture is right.";

type Answers = NonNullable<PlanPart["answers"]>;

/** The server's next question for a script and answers. */
async function nextQuestion(script: Record<string, unknown>, answers = {}) {
  return planCall("next_question", { script, answers });
}

/** A question the server says is open, with one answer to give it. */
async function openQuestion(script: Record<string, unknown>, answers = {}) {
  const { plan } = await nextQuestion(script, answers);
  const question = plan.question;
  if (question === undefined) throw new Error("The plan has no question.");
  const other = question.answers.find((one) => one.recommended !== true);
  const choice = other ?? question.answers[0];
  if (choice === undefined) throw new Error("The question has no answers.");
  return { plan, question, choice };
}

/** One question answered already, so the carried answers are not empty. */
async function oneAnswered() {
  const { question, choice } = await openQuestion(example());
  const { plan } = await planCall("answer_question", {
    script: example(),
    answers: {},
    question: question.id,
    choice: choice.id,
  });
  if (plan.script === undefined || plan.answers === undefined) {
    throw new Error("The answer gave no script or answers.");
  }
  return { script: plan.script, answers: plan.answers };
}

/** A part-two talk: the sketch is right, the chat asked, the visitor answers. */
const partTwo = (line: string) =>
  talk(FIRST, `Here is a sketch.\n\n${READY_ASK}`, RIGHT, "A question.", line);

const ofType = (lines: Record<string, unknown>[], type: string) =>
  lines.filter((line) => line.type === type);

describe("the request's answers and tap", () => {
  const good = () => ({ talk: talk(FIRST), script: example() });
  const answer = { choice: "once", by: "visitor" };

  test.each([
    ["answers that are text", { answers: "all of them" }],
    ["answers that are a list", { answers: [answer] }],
    ["an answer that is not an object", { answers: { "read-down-2": "once" } }],
    [
      "an answer with no choice",
      { answers: { "read-down-2": { by: "visitor" } } },
    ],
    [
      "an answer by someone else",
      { answers: { "read-down-2": { choice: "once", by: "model" } } },
    ],
    [
      "an answer with more than choice, by, and note",
      { answers: { "read-down-2": { ...answer, html: "<b>" } } },
    ],
    [
      "a note that is not text",
      { answers: { "read-down-2": { ...answer, note: 7 } } },
    ],
    [
      "a note of 201 characters",
      { answers: { "read-down-2": { ...answer, note: "n".repeat(201) } } },
    ],
    ["a question id with a space in it", { answers: { "read down": answer } }],
    [
      "a choice id with a slash in it",
      { answers: { "read-down-2": { choice: "a/b", by: "visitor" } } },
    ],
    [
      "a question id of 65 characters",
      { answers: { ["q".repeat(65)]: answer } },
    ],
    [
      "65 answers, more than the server's plan can hold",
      {
        answers: Object.fromEntries(
          Array.from({ length: 65 }, (_, index) => [
            `q-${String(index)}`,
            answer,
          ]),
        ),
      },
    ],
    ["a tap that is text", { tap: "person-now" }],
    [
      "a tap with a question and no choice",
      { tap: { question: "read-down-2" } },
    ],
    ["a tap with a choice and no question", { tap: { choice: "person-now" } }],
    [
      "a tap with more than question and choice",
      { tap: { question: "read-down-2", choice: "person-now", by: "visitor" } },
    ],
    ["a tap with rest that is not true", { tap: { rest: false } }],
    [
      "a tap with rest and a question",
      { tap: { rest: true, question: "read-down-2" } },
    ],
    [
      "a tap whose ids are not ids",
      { tap: { question: "read down", choice: "<b>now</b>" } },
    ],
    [
      "a tap with no script",
      { script: null, tap: { question: "read-down-2", choice: "person-now" } },
    ],
  ])("%s gets 400, and nothing it sent is said back", async (_, more) => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps, server } = makeDeps({ driver });
    const { response, raw } = await runChat({ ...good(), ...more }, deps);
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = JSON.parse(raw) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(["error"]);
    for (const sent of ["read-down", "person-now", "once", "nnnn", "<b>"]) {
      expect(raw).not.toContain(sent);
    }
    expect(driver.sent).toHaveLength(0);
    expect(server.sent).toHaveLength(0);
  });

  test("64 answers go through, as many as the server's plan can hold", async () => {
    const forty = Object.fromEntries(
      Array.from({ length: 64 }, (_, index) => [`q-${String(index)}`, answer]),
    );
    const { deps } = makeDeps({ driver: fakeDriver([says("Hello.")]) });
    const { response, lines } = await runChat(
      { ...good(), answers: forty },
      deps,
    );
    expect(response.status).toBe(200);
    expect(lines.at(-1)).toEqual({ type: "done" });
  });

  test("answers that are null, or left out, go through", async () => {
    for (const more of [{ answers: null }, {}]) {
      const { deps } = makeDeps({ driver: fakeDriver([says("Hello.")]) });
      const { response, lines } = await runChat({ ...good(), ...more }, deps);
      expect(response.status).toBe(200);
      expect(lines.at(-1)).toEqual({ type: "done" });
    }
  });

  test("answers the server gave go through, notes and all", async () => {
    const { script, answers } = await oneAnswered();
    const noted: Answers = Object.fromEntries(
      Object.entries(answers).map(([id, one]) => [
        id,
        { ...one, note: "n".repeat(200) },
      ]),
    );
    const { deps } = makeDeps({ driver: fakeDriver([says("Hello.")]) });
    const { response, lines } = await runChat(
      { talk: talk(FIRST), script, answers: noted },
      deps,
    );
    expect(response.status).toBe(200);
    expect(lines.at(-1)).toEqual({ type: "done" });
  });
});

// Direction/20, fix A: a tap is applied by the Worker, and the Worker says
// what comes next. The model is never called for a tap. part-two.test.ts
// holds the words on every path.
describe("a tap", () => {
  /** A driver that has no reply, so any call to it fails the turn. */
  const silent = () => fakeDriver([]);

  test("is applied by the Worker, with the carried script and answers, and the model is never called", async () => {
    const { script, answers } = await oneAnswered();
    const { question, choice } = await openQuestion(script, answers);
    const driver = silent();
    const { deps, server } = makeDeps({ driver });
    const { lines } = await runChat(
      {
        talk: partTwo(choice.label),
        script,
        answers,
        tap: { question: question.id, choice: choice.id },
      },
      deps,
    );
    const sent = server.calls("answer_question");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.params.arguments).toEqual({
      script,
      answers,
      question: question.id,
      choice: choice.id,
    });
    expect(driver.sent).toHaveLength(0);
    expect(lines.at(-1)).toEqual({ type: "done" });
  });

  test("sends the tool lines, script, answers, and plan, then the next question, all from code", async () => {
    const { script, answers } = await oneAnswered();
    const { question, choice } = await openQuestion(script, answers);
    const { plan } = await planCall("answer_question", {
      script,
      answers,
      question: question.id,
      choice: choice.id,
    });
    const { plan: next } = await planCall("next_question", {
      script: plan.script,
      answers: plan.answers,
    });
    const { deps } = makeDeps({ driver: silent() });
    const { lines } = await runChat(
      {
        talk: partTwo(choice.label),
        script,
        answers,
        tap: { question: question.id, choice: choice.id },
      },
      deps,
    );
    const asked = next.question;
    if (asked === undefined) throw new Error("The plan has no next question.");
    expect(lines).toEqual([
      { type: "start", mode: "recorded" },
      { type: "tool", phase: "start", call: "c1", tool: "answer_question" },
      {
        type: "tool",
        phase: "end",
        call: "c1",
        tool: "answer_question",
        ok: true,
        note: `Recorded. The failure plan is ${String(plan.answered)} of ${String(plan.total)}.`,
      },
      { type: "script", script: plan.script, link: plan.link },
      { type: "answers", answers: plan.answers },
      {
        type: "plan",
        answered: plan.answered,
        total: plan.total,
        complete: plan.complete,
      },
      { type: "tool", phase: "start", call: "c2", tool: "next_question" },
      {
        type: "tool",
        phase: "end",
        call: "c2",
        tool: "next_question",
        ok: true,
        note: `Question ${String(next.answered + 1)} of ${String(next.total)}.`,
      },
      {
        type: "plan",
        answered: next.answered,
        total: next.total,
        complete: false,
        found: next.found,
        builtIn: next.builtIn,
        sheet: next.sheet,
      },
      { type: "text", text: `${GOT_IT} ${asked.text}` },
      {
        type: "question",
        question: asked,
        answered: next.answered,
        total: next.total,
      },
      { type: "done" },
    ]);
  });

  test("the Worker's next_question is sent the tap's answers, so the next question follows them", async () => {
    const { script, answers } = await oneAnswered();
    const { question, choice } = await openQuestion(script, answers);
    const { plan } = await planCall("answer_question", {
      script,
      answers,
      question: question.id,
      choice: choice.id,
    });
    const { deps, server } = makeDeps({ driver: silent() });
    await runChat(
      {
        talk: partTwo(choice.label),
        script,
        answers,
        tap: { question: question.id, choice: choice.id },
      },
      deps,
    );
    expect(server.calls("next_question")[0]?.params.arguments).toEqual({
      script: plan.script,
      answers: plan.answers,
    });
  });

  test("use the recommended answer for the rest: answer_rest with the carried script and answers, and the plan is complete", async () => {
    const { script, answers } = await oneAnswered();
    const { plan } = await planCall("answer_rest", { script, answers });
    const driver = silent();
    const { deps, server } = makeDeps({ driver });
    const { lines } = await runChat(
      {
        talk: partTwo("Use the recommended answer for the rest."),
        script,
        answers,
        tap: { rest: true },
      },
      deps,
    );
    expect(server.calls("answer_rest")[0]?.params.arguments).toEqual({
      script,
      answers,
    });
    expect(server.calls("answer_question")).toHaveLength(0);
    expect(lines.slice(1, 6)).toEqual([
      { type: "tool", phase: "start", call: "c1", tool: "answer_rest" },
      {
        type: "tool",
        phase: "end",
        call: "c1",
        tool: "answer_rest",
        ok: true,
        note: `Recorded. The failure plan is ${String(plan.total)} of ${String(plan.total)}.`,
      },
      { type: "script", script: plan.script, link: plan.link },
      { type: "answers", answers: plan.answers },
      {
        type: "plan",
        answered: plan.total,
        total: plan.total,
        complete: true,
      },
    ]);
    const done = (
      await planCall("next_question", {
        script: plan.script,
        answers: plan.answers,
      })
    ).plan;
    expect(ofType(lines, "text")).toEqual([
      { type: "text", text: planDone(done.total, done.builtIn ?? -1) },
    ]);
    expect(driver.sent).toHaveLength(0);
  });

  test("the server refusing it is a failed tool line, nothing changes, and code says so with the question again", async () => {
    const { script, answers } = await oneAnswered();
    const { question } = await openQuestion(script, answers);
    const driver = silent();
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat(
      {
        talk: partTwo("A made-up answer."),
        script,
        answers,
        tap: { question: question.id, choice: "no-such-choice" },
      },
      deps,
    );
    expect(lines[2]).toMatchObject({
      type: "tool",
      phase: "end",
      tool: "answer_question",
      ok: false,
    });
    for (const type of ["script", "answers"]) {
      expect(ofType(lines, type)).toEqual([]);
    }
    expect(ofType(lines, "text")).toEqual([
      { type: "text", text: TAP_NOT_TAKEN },
    ]);
    expect(ofType(lines, "question").at(-1)?.question).toEqual(question);
    expect(driver.sent).toHaveLength(0);
    expect(lines.at(-1)).toEqual({ type: "done" });
  });
});

describe("the model's tools", () => {
  // Direction/25: the five in the config, then the Worker's own reply tool,
  // which is the only way to speak to the visitor.
  // With the short prompt (direction/29), get_kit comes after the five.
  test("are the five in the config, in its order, then get_kit, then reply", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent[0]?.tools.map((tool) => tool.name)).toEqual([
      "check_scene",
      "change_scene",
      "next_question",
      "answer_question",
      "answer_rest",
      "get_kit",
      "reply",
    ]);
  });

  test("never show script or answers, but for check_scene's one whole script", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    const tools = driver.sent[0]?.tools ?? [];
    // The five, get_kit (direction/29), and reply (direction/25).
    expect(tools).toHaveLength(7);
    for (const tool of tools) {
      const schema = tool.input_schema as {
        properties?: Record<string, unknown>;
        required?: string[];
      };
      const shown = [
        ...Object.keys(schema.properties ?? {}),
        ...(schema.required ?? []),
      ];
      expect(shown, tool.name).not.toContain("answers");
      if (tool.name === "check_scene") continue;
      expect(shown, tool.name).not.toContain("script");
    }
    const answer = tools.find((tool) => tool.name === "answer_question")
      ?.input_schema as { properties: Record<string, unknown> };
    expect(Object.keys(answer.properties).sort()).toEqual([
      "choice",
      "note",
      "question",
    ]);
  });

  test("next_question is filled with the carried script and answers, over any the model sends", async () => {
    const { script, answers } = await oneAnswered();
    const driver = fakeDriver([
      calls([
        use("next_question", { script: { cast: [] }, answers: { x: {} } }),
      ]),
      says("Here is the next one."),
    ]);
    const { deps, server } = makeDeps({ driver });
    await runChat({ talk: partTwo(RIGHT), script, answers }, deps);
    expect(server.calls("next_question")[0]?.params.arguments).toEqual({
      script,
      answers,
    });
  });

  test("next_question with nothing drawn never reaches the server", async () => {
    const driver = fakeDriver([
      calls([use("next_question", {})]),
      says("Sorry."),
    ]);
    const { deps, server } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(server.calls("next_question")).toHaveLength(0);
    expect(JSON.stringify(driver.sent[1]?.messages.at(-1))).toContain(
      NOTHING_DRAWN,
    );
  });

  test("next_question: code says the count and the question, the page gets question and plan lines, and the model isn't called again", async () => {
    const script = example();
    const { plan } = await nextQuestion(script);
    const driver = fakeDriver([calls([use("next_question", {})])]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: partTwo(RIGHT), script }, deps);
    expect(driver.sent).toHaveLength(1);
    const asked = plan.question;
    if (asked === undefined) throw new Error("The plan has no question.");
    expect(ofType(lines, "text")).toEqual([
      {
        type: "text",
        text: `${planOpening(plan.found ?? -1, plan.builtIn ?? -1, plan.total)}\n\n${asked.text}`,
      },
    ]);
    expect(ofType(lines, "question")).toEqual([
      {
        type: "question",
        question: asked,
        answered: plan.answered,
        total: plan.total,
      },
    ]);
    expect(ofType(lines, "plan")).toEqual([
      {
        type: "plan",
        answered: plan.answered,
        total: plan.total,
        complete: false,
        found: plan.found,
        builtIn: plan.builtIn,
        sheet: plan.sheet,
      },
    ]);
    expect(lines.at(-1)).toEqual({ type: "done" });
    const ends = ofType(lines, "tool").filter((line) => line.phase === "end");
    expect(ends).toEqual([
      {
        type: "tool",
        phase: "end",
        call: "c1",
        tool: "next_question",
        ok: true,
        note: `Question ${String(plan.answered + 1)} of ${String(plan.total)}.`,
      },
    ]);
  });

  test("a typed answer: answer_question is filled in, what the Worker carries moves on, and code carries the plan on", async () => {
    const script = example();
    const { question, choice } = await openQuestion(script);
    const note = "We would call them first.";
    const { plan } = await planCall("answer_question", {
      script,
      answers: {},
      question: question.id,
      choice: choice.id,
      note,
    });
    const { plan: next } = await nextQuestion(plan.script ?? {}, plan.answers);
    const driver = fakeDriver([
      calls([
        use("answer_question", {
          question: question.id,
          choice: choice.id,
          note,
        }),
      ]),
    ]);
    const { deps, server } = makeDeps({ driver });
    const { lines } = await runChat(
      { talk: partTwo(note), script, answers: {} },
      deps,
    );
    expect(driver.sent).toHaveLength(1);
    expect(server.calls("answer_question")[0]?.params.arguments).toEqual({
      script,
      answers: {},
      question: question.id,
      choice: choice.id,
      note,
    });
    expect(server.calls("next_question")[0]?.params.arguments).toEqual({
      script: plan.script,
      answers: plan.answers,
    });
    expect(ofType(lines, "answers")).toEqual([
      { type: "answers", answers: plan.answers },
    ]);
    expect(ofType(lines, "script")).toEqual([
      { type: "script", script: plan.script, link: plan.link },
    ]);
    expect(plan.answers?.[question.id]).toEqual({
      choice: choice.id,
      by: "visitor",
      note,
    });
    const asked = next.question;
    expect(ofType(lines, "text")).toEqual([
      {
        type: "text",
        text:
          asked === undefined
            ? planDone(next.total, next.builtIn ?? -1)
            : `${GOT_IT} ${asked.text}`,
      },
    ]);
  });

  test("answer_rest from the visitor's own words completes the plan, and code says so only at N of N", async () => {
    const { script, answers } = await oneAnswered();
    const [kept] = Object.keys(answers);
    const driver = fakeDriver([calls([use("answer_rest", {})])]);
    const { deps, server } = makeDeps({ driver });
    const { lines } = await runChat(
      { talk: partTwo("Just use what you recommend."), script, answers },
      deps,
    );
    expect(driver.sent).toHaveLength(1);
    expect(server.calls("answer_rest")[0]?.params.arguments).toEqual({
      script,
      answers,
    });
    const plans = ofType(lines, "plan");
    const last = plans.at(-1) as { answered: number; total: number };
    expect(last).toMatchObject({ complete: true });
    expect(last.answered).toBe(last.total);
    const carried = (ofType(lines, "answers").at(-1)?.answers ?? {}) as Answers;
    expect(Object.keys(carried)).toHaveLength(last.total);
    expect(carried[kept ?? ""]).toEqual(answers[kept ?? ""]);
    for (const [id, one] of Object.entries(carried)) {
      if (id !== kept) expect(one.by).toBe("recommended");
    }
    expect(ofType(lines, "question")).toEqual([]);
    const done = (
      await planCall("next_question", {
        script: ofType(lines, "script").at(-1)?.script,
        answers: carried,
      })
    ).plan;
    expect(ofType(lines, "text")).toEqual([
      { type: "text", text: planDone(done.total, done.builtIn ?? -1) },
    ]);
  });
});

describe("the counted question", () => {
  test("the N the chat says, and the page's plan line, are the server's total", async () => {
    const script = example();
    const { plan } = await nextQuestion(script);
    expect(plan.total).toBeGreaterThan(0);
    const driver = fakeDriver([calls([use("next_question", {})])]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: partTwo(RIGHT), script }, deps);
    const said = ofType(lines, "text")
      .map((line) => line.text as string)
      .join("");
    expect(said).toContain(
      `${String(plan.total)} ${plan.total === 1 ? "needs" : "need"} your call.`,
    );
    expect(ofType(lines, "plan")[0]?.total).toBe(plan.total);
  });
});

describe("a tap's turn and the caps", () => {
  const tapTurn = async () => {
    const script = example();
    const { question, choice } = await openQuestion(script);
    return {
      talk: partTwo(choice.label),
      script,
      answers: {},
      tap: { question: question.id, choice: choice.id },
    };
  };

  test("counts as one of the caller's turns this hour", async () => {
    const body = await tapTurn();
    const { deps, counter } = makeDeps({ driver: fakeDriver([says("Next.")]) });
    await runChat(body, deps);
    const held = JSON.parse(counter.held()) as { hits: [string, number][] };
    expect(held.hits.map(([, count]) => count)).toEqual([1]);
  });

  test("over the hour's cap stops with rate, and the tap is never applied", async () => {
    const body = await tapTurn();
    const driver = fakeDriver(() => says("Next."));
    const { deps, server } = makeDeps({ driver });
    for (let turn = 0; turn < 60; turn += 1) await runChat(body, deps);
    expect(server.calls("answer_question")).toHaveLength(60);
    const { lines } = await runChat(body, deps);
    expect(lines.at(-1)).toMatchObject({ type: "stop", reason: "rate" });
    expect(server.calls("answer_question")).toHaveLength(60);
    // A tap never calls the model (direction/20, fix A).
    expect(driver.sent).toHaveLength(0);
  });

  test("its line counts as a visitor message toward the talk's turns", async () => {
    const body = await tapTurn();
    const long = talk(
      ...Array.from({ length: 120 }, (_, index) => `Line ${String(index)}.`),
      String(body.talk.at(-1)?.text),
    );
    const driver = fakeDriver([says("Next.")]);
    const { deps, server } = makeDeps({ driver });
    const { lines } = await runChat({ ...body, talk: long }, deps);
    expect(lines.at(-1)).toMatchObject({ type: "stop", reason: "turns" });
    expect(server.calls("answer_question")).toHaveLength(0);
    expect(driver.sent).toHaveLength(0);
  });

  test("on a spent day stops with day, and the tap is never applied", async () => {
    const body = await tapTurn();
    const driver = fakeDriver([says("Next.")]);
    const { deps, server, counter } = makeDeps({ driver });
    await counter.spend("2026-12-06", 2);
    const { lines } = await runChat(body, deps);
    expect(lines.at(-1)).toMatchObject({ type: "stop", reason: "day" });
    expect(server.calls("answer_question")).toHaveLength(0);
  });
});

describe("the prompt in part two", () => {
  // A tap calls no model, so the turns that do are a sketch and typed answers.
  test("the system prompt and tools are the same, byte for byte, on a sketch turn and on typed answers", async () => {
    const script = example();
    const { question, choice } = await openQuestion(script);
    const typed = calls([
      use("answer_question", {
        question: question.id,
        choice: choice.id,
        note: "In my words.",
      }),
    ]);
    const driver = fakeDriver([says("A sketch."), typed, typed]);
    const { deps } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    await runChat({ talk: partTwo("In my words."), script, answers: {} }, deps);
    await runChat({ talk: partTwo("In my words."), script, answers: {} }, deps);
    const [one, ...rest] = driver.sent;
    expect(rest).toHaveLength(2);
    for (const call of rest) {
      expect(JSON.stringify(call.system)).toBe(JSON.stringify(one?.system));
      expect(JSON.stringify(call.tools)).toBe(JSON.stringify(one?.tools));
    }
  });
});

describe("recorded mode", () => {
  test("a tap never reaches the recording: the Worker applies it, and code says the next question", async () => {
    const script = example();
    const { question, choice } = await openQuestion(script);
    const recording: Recording = {
      id: "plan",
      chip: FIRST,
      trade: "store",
      turns: [
        { visitor: FIRST, replies: [{ content: [], stop_reason: "end_turn" }] },
      ],
    };
    const { deps, server } = makeDeps({ driver: recordedDriver([recording]) });
    const { lines } = await runChat(
      {
        talk: talk(FIRST, "A sketch.", choice.label),
        script,
        answers: {},
        tap: { question: question.id, choice: choice.id },
      },
      deps,
    );
    expect(server.calls("answer_question")).toHaveLength(1);
    expect(server.calls("next_question")).toHaveLength(1);
    const said = ofType(lines, "text")
      .map((line) => String(line.text))
      .join("");
    expect(
      said.startsWith(`${GOT_IT} `) ||
        /^Your failure plan is done\. /.test(said),
    ).toBe(true);
    expect(lines.at(-1)).toEqual({ type: "done" });
  });
});

describe("the recorded talks, against the real server", () => {
  const REST = "Use the recommended answer for the rest.";

  type Question = NonNullable<PlanPart["question"]>;

  test.each(RECORDINGS.map((recording) => [recording.id, recording] as const))(
    "%s plays part one by its own lines, then part two goes by taps, from code, to N of N",
    async (_, recording) => {
      const driver = recordedDriver([recording]);
      const { deps, server } = makeDeps({ driver });
      // What the page keeps between turns.
      const page = {
        talk: [] as { role: "visitor" | "chat"; text: string }[],
        script: null as Record<string, unknown> | null,
        answers: null as Answers | null,
        question: null as Question | null,
      };
      const play = async (
        said: string,
        tap: Record<string, unknown> | null,
      ) => {
        page.talk.push({ role: "visitor", text: said });
        const before = { script: page.script, answers: page.answers ?? {} };
        const { lines } = await runChat(
          {
            talk: page.talk,
            script: page.script,
            answers: page.answers,
            ...(tap === null ? {} : { tap }),
          },
          deps,
        );
        page.script =
          (ofType(lines, "script").at(-1)?.script as typeof page.script) ??
          page.script;
        page.answers =
          (ofType(lines, "answers").at(-1)?.answers as Answers | undefined) ??
          page.answers;
        page.question =
          (ofType(lines, "question").at(-1)?.question as
            Question | undefined) ?? null;
        page.talk.push({
          role: "chat",
          text: ofType(lines, "text")
            .map((line) => String(line.text))
            .join(""),
        });
        return { lines, before };
      };

      // Part one: each of the recording's own lines, each offering the next.
      let right: Record<string, unknown>[] = [];
      for (const [index, turn] of recording.turns.entries()) {
        const { lines } = await play(turn.visitor, null);
        expect(lines.at(-1), `turn ${String(index)}`).toEqual({
          type: "done",
        });
        const next = recording.turns[index + 1]?.visitor;
        expect(ofType(lines, "suggest"), `turn ${String(index)}`).toEqual(
          next === undefined ? [] : [{ type: "suggest", replies: [next] }],
        );
        right = lines;
      }

      // The picture is right: the count is the server's, and a question is asked.
      const counted = ofType(right, "plan")[0] as {
        total: number;
        answered: number;
        found: number;
        builtIn: number;
      };
      expect(counted.answered).toBe(0);
      expect(
        ofType(right, "text")
          .map((line) => String(line.text))
          .join(""),
      ).toContain(planOpening(counted.found, counted.builtIn, counted.total));
      // A plan whose every trouble is built in has nothing to ask, and is
      // complete from the start (direction/21).
      if (counted.total === 0) {
        expect(page.question).toBeNull();
        expect(ofType(right, "plan")[0]).toMatchObject({ complete: true });
        return;
      }
      expect(page.question).not.toBeNull();

      // A tap on the recommended answer, then the rest, as a visitor might.
      const first = page.question;
      const pick = first?.answers.find((one) => one.recommended === true);
      if (first === null || pick === undefined) throw new Error("No question.");
      const tapped = await play(pick.label, {
        question: first.id,
        choice: pick.id,
      });
      const rest = await play(REST, { rest: true });
      expect(server.calls("answer_question")).toHaveLength(1);
      expect(server.calls("answer_question")[0]?.params.arguments).toEqual({
        ...tapped.before,
        question: first.id,
        choice: pick.id,
      });
      expect(server.calls("answer_rest")).toHaveLength(1);
      expect(server.calls("answer_rest")[0]?.params.arguments).toEqual(
        rest.before,
      );

      // The tapped answer is the visitor's, and the rest are recommended.
      const final = page.answers ?? {};
      const last = ofType(rest.lines, "plan").at(-1) as {
        answered: number;
        total: number;
        complete: boolean;
      };
      expect(last.complete).toBe(true);
      expect(last.answered).toBe(last.total);
      expect(last.total).toBe(counted.total);
      expect(Object.keys(final)).toHaveLength(last.total);
      expect(
        Object.values(final).filter((one) => one.by === "visitor"),
      ).toHaveLength(1);
      expect(ofType(rest.lines, "question")).toEqual([]);
      expect(ofType(rest.lines, "text")).toEqual([
        {
          type: "text",
          text: planDone(counted.total, counted.builtIn),
        },
      ]);

      // The recording holds no part two: its last turn only asks for the plan.
      const lastTurn = recording.turns.at(-1);
      expect(lastTurn?.replies.flatMap((reply) => reply.content)).toEqual([
        expect.objectContaining({ type: "tool_use", name: "next_question" }),
      ]);
    },
  );
});
