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
import type { ModelCall } from "./drivers/driver.ts";
import { recordedDriver, type Recording } from "./drivers/recorded.ts";
import { RECORDINGS } from "./recordings.ts";
import { DRAWN_NOW, NOTHING_DRAWN, TAP_APPLIED, TAP_REFUSED } from "./turn.ts";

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
  talk(FIRST, "Here is a sketch. Is it right?", RIGHT, "A question.", line);

const ofType = (lines: Record<string, unknown>[], type: string) =>
  lines.filter((line) => line.type === type);

const toolUses = (call: ModelCall | undefined) =>
  (call?.messages ?? []).flatMap((message) =>
    typeof message.content === "string"
      ? []
      : message.content.filter((block) => block.type === "tool_use"),
  );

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

describe("a tap", () => {
  test("is applied by the Worker, with the carried script and answers, before the model is called", async () => {
    const { script, answers } = await oneAnswered();
    const { question, choice } = await openQuestion(script, answers);
    const driver = fakeDriver([says("Next question.")]);
    const { deps, server } = makeDeps({ driver });
    // The model is called only once the server has the tap.
    let appliedFirst = false;
    const watched = {
      ...driver,
      call: (request: ModelCall, onText: (piece: string) => void) => {
        appliedFirst = server.calls("answer_question").length === 1;
        return driver.call(request, onText);
      },
    };
    deps.driver = watched;
    await runChat(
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
    expect(appliedFirst).toBe(true);
  });

  test("never reaches the model: its call holds no tap, and no tool call for it", async () => {
    const { script, answers } = await oneAnswered();
    const { question, choice } = await openQuestion(script, answers);
    const driver = fakeDriver([says("Next question.")]);
    const { deps } = makeDeps({ driver });
    await runChat(
      {
        talk: partTwo(choice.label),
        script,
        answers,
        tap: { question: question.id, choice: choice.id },
      },
      deps,
    );
    const call = driver.sent[0];
    expect(toolUses(call)).toEqual([]);
    expect(JSON.stringify(call?.messages)).not.toContain('"tap"');
  });

  test("sends the tool lines, then script, answers, and plan, then the model's turn", async () => {
    const { script, answers } = await oneAnswered();
    const { question, choice } = await openQuestion(script, answers);
    const { plan } = await planCall("answer_question", {
      script,
      answers,
      question: question.id,
      choice: choice.id,
    });
    const driver = fakeDriver([says("Next question.")]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat(
      {
        talk: partTwo(choice.label),
        script,
        answers,
        tap: { question: question.id, choice: choice.id },
      },
      deps,
    );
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
      { type: "text", text: "Next question." },
      { type: "done" },
    ]);
    expect(plan.answers?.[question.id]).toEqual({
      choice: choice.id,
      by: "visitor",
    });
  });

  test("the model is told it was recorded, and sees the changed script", async () => {
    const { script, answers } = await oneAnswered();
    const { question, choice } = await openQuestion(script, answers);
    const { parts, plan } = await planCall("answer_question", {
      script,
      answers,
      question: question.id,
      choice: choice.id,
    });
    const driver = fakeDriver([says("Next question.")]);
    const { deps } = makeDeps({ driver });
    await runChat(
      {
        talk: partTwo(choice.label),
        script,
        answers,
        tap: { question: question.id, choice: choice.id },
      },
      deps,
    );
    expect(driver.sent[0]?.messages.at(-1)).toEqual({
      role: "user",
      content: [
        { type: "text", text: choice.label },
        { type: "text", text: `${TAP_APPLIED}\n${parts[0] ?? ""}` },
        {
          type: "text",
          text: `${DRAWN_NOW}\n${JSON.stringify(plan.script)}`,
        },
      ],
    });
  });

  test("a next_question after it is sent the tap's answers, so the model asks the next one", async () => {
    const { script, answers } = await oneAnswered();
    const { question, choice } = await openQuestion(script, answers);
    const { plan } = await planCall("answer_question", {
      script,
      answers,
      question: question.id,
      choice: choice.id,
    });
    const driver = fakeDriver([
      calls([use("next_question", {})]),
      says("Next question."),
    ]);
    const { deps, server } = makeDeps({ driver });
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
    const driver = fakeDriver([says("Your failure plan is complete.")]);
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
  });

  test("the server refusing it is a failed tool line, nothing changes, and the model is told", async () => {
    const { script, answers } = await oneAnswered();
    const { question } = await openQuestion(script, answers);
    const driver = fakeDriver([says("Let me ask again.")]);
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
    for (const type of ["script", "answers", "plan"]) {
      expect(ofType(lines, type)).toEqual([]);
    }
    expect(driver.sent[0]?.messages.at(-1)?.content).toEqual([
      { type: "text", text: "A made-up answer." },
      {
        type: "text",
        text: expect.stringMatching(`^${TAP_REFUSED}\n.`) as string,
      },
      { type: "text", text: `${DRAWN_NOW}\n${JSON.stringify(script)}` },
    ]);
    expect(lines.at(-1)).toEqual({ type: "done" });
  });
});

describe("the model's tools", () => {
  test("are the five in the config, in its order", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent[0]?.tools.map((tool) => tool.name)).toEqual([
      "check_scene",
      "change_scene",
      "next_question",
      "answer_question",
      "answer_rest",
    ]);
  });

  test("never show script or answers, but for check_scene's one whole script", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    const tools = driver.sent[0]?.tools ?? [];
    expect(tools).toHaveLength(5);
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

  test("next_question: the model reads part 1 only, and the page gets question and plan lines", async () => {
    const script = example();
    const { parts, plan } = await nextQuestion(script);
    const driver = fakeDriver([
      calls([use("next_question", {})]),
      says("Now let's plan for what can go wrong."),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: partTwo(RIGHT), script }, deps);
    const results = driver.sent[1]?.messages.at(-1)?.content;
    expect(results).toEqual([
      {
        type: "tool_result",
        tool_use_id: expect.any(String) as string,
        content: parts[0],
      },
    ]);
    expect(ofType(lines, "question")).toEqual([
      {
        type: "question",
        question: plan.question,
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

  test("a typed answer: answer_question is filled in, and what the Worker carries moves on", async () => {
    const script = example();
    const { question, choice } = await openQuestion(script);
    const note = "We would call them first.";
    const { parts, plan } = await planCall("answer_question", {
      script,
      answers: {},
      question: question.id,
      choice: choice.id,
      note,
    });
    const driver = fakeDriver([
      calls([
        use("answer_question", {
          question: question.id,
          choice: choice.id,
          note,
        }),
      ]),
      calls([use("next_question", {})]),
      says("Next one."),
    ]);
    const { deps, server } = makeDeps({ driver });
    const { lines } = await runChat(
      { talk: partTwo(note), script, answers: {} },
      deps,
    );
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
    expect(JSON.stringify(driver.sent[1]?.messages.at(-1))).toContain(
      JSON.stringify(parts[0]).slice(1, -1),
    );
    expect(JSON.stringify(driver.sent[1]?.messages.at(-1))).not.toContain(
      "#scene=",
    );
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
  });

  test("of two questions in a turn, only the last is sent, and one answered in the turn is not", async () => {
    const script = example();
    const first = await openQuestion(script);
    const { plan: answered } = await planCall("answer_question", {
      script,
      answers: {},
      question: first.question.id,
      choice: first.choice.id,
    });
    const { plan: second } = await nextQuestion(
      answered.script ?? {},
      answered.answers,
    );
    const driver = fakeDriver([
      calls([use("next_question", {})]),
      calls([
        use("answer_question", {
          question: first.question.id,
          choice: first.choice.id,
        }),
      ]),
      calls([use("next_question", {})]),
      says("Next one."),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: partTwo(RIGHT), script }, deps);
    const questions = ofType(lines, "question");
    expect(questions).toHaveLength(second.question === undefined ? 0 : 1);
    if (second.question !== undefined) {
      expect(questions[0]?.question).toEqual(second.question);
    }
    expect(ofType(lines, "plan")).toHaveLength(3);
  });

  test("a question answered in its own turn sends no question line", async () => {
    const script = example();
    const { question, choice } = await openQuestion(script);
    const driver = fakeDriver([
      calls([use("next_question", {})]),
      calls([
        use("answer_question", { question: question.id, choice: choice.id }),
      ]),
      says("Thanks."),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: partTwo(RIGHT), script }, deps);
    expect(ofType(lines, "question")).toEqual([]);
  });

  test("answer_rest completes the plan: every open question takes its recommended answer", async () => {
    const { script, answers } = await oneAnswered();
    const [kept] = Object.keys(answers);
    const driver = fakeDriver([
      calls([use("answer_rest", {})]),
      calls([use("next_question", {})]),
      says("Your failure plan is complete."),
    ]);
    const { deps, server } = makeDeps({ driver });
    const { lines } = await runChat(
      { talk: partTwo("Just use what you recommend."), script, answers },
      deps,
    );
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
  });

  test("change_scene after an answer builds on the answered script", async () => {
    const script = example();
    const { question, choice } = await openQuestion(script);
    const { plan } = await planCall("answer_question", {
      script,
      answers: {},
      question: question.id,
      choice: choice.id,
    });
    const changes = [
      { op: "replace", path: "/beats/0/caption", value: "A customer writes." },
    ];
    const driver = fakeDriver([
      calls([
        use("answer_question", { question: question.id, choice: choice.id }),
      ]),
      calls([use("change_scene", { changes })]),
      says("Done."),
    ]);
    const { deps, server } = makeDeps({ driver });
    await runChat({ talk: partTwo(RIGHT), script }, deps);
    expect(server.calls("change_scene")[0]?.params.arguments).toEqual({
      script: plan.script,
      changes,
    });
  });
});

describe("the counted question", () => {
  test("the N the model reads, and the page's plan line, are the server's total", async () => {
    const script = example();
    const { plan } = await nextQuestion(script);
    expect(plan.total).toBeGreaterThan(0);
    const driver = fakeDriver([
      calls([use("next_question", {})]),
      says("Now let's plan for what can go wrong."),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: partTwo(RIGHT), script }, deps);
    expect(JSON.stringify(driver.sent[1]?.messages.at(-1))).toContain(
      `of ${String(plan.total)}`,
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
    expect(driver.sent).toHaveLength(60);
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

  test("its tool call is one of the turn's six", async () => {
    const body = await tapTurn();
    const driver = fakeDriver((_, index) =>
      index < 7 ? calls([use("next_question", {})]) : says("Here it is."),
    );
    const { deps, server } = makeDeps({ driver });
    await runChat(body, deps);
    expect(server.calls("answer_question")).toHaveLength(1);
    expect(server.calls("next_question")).toHaveLength(5);
  });
});

describe("the prompt in part two", () => {
  test("the system prompt and tools are the same, byte for byte, on a sketch turn, a tap turn, and a typed turn", async () => {
    const script = example();
    const { question, choice } = await openQuestion(script);
    const driver = fakeDriver([
      says("A sketch."),
      says("Next."),
      calls([
        use("answer_question", {
          question: question.id,
          choice: choice.id,
          note: "In my words.",
        }),
      ]),
      says("Next."),
    ]);
    const { deps } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    await runChat(
      {
        talk: partTwo(choice.label),
        script,
        answers: {},
        tap: { question: question.id, choice: choice.id },
      },
      deps,
    );
    await runChat({ talk: partTwo("In my words."), script, answers: {} }, deps);
    const [one, ...rest] = driver.sent;
    expect(rest).toHaveLength(3);
    for (const call of rest) {
      expect(JSON.stringify(call.system)).toBe(JSON.stringify(one?.system));
      expect(JSON.stringify(call.tools)).toBe(JSON.stringify(one?.tools));
    }
  });
});

describe("recorded mode", () => {
  test("a tap's label picks the recording's turn, the Worker applies the tap, and the recording holds only the model's words and its next_question", async () => {
    const script = example();
    const { question, choice } = await openQuestion(script);
    const recording: Recording = {
      id: "plan",
      chip: FIRST,
      trade: "store",
      turns: [
        { visitor: FIRST, replies: [{ content: [], stop_reason: "end_turn" }] },
        {
          visitor: choice.label,
          replies: [
            {
              content: [
                {
                  type: "tool_use",
                  id: "r1",
                  name: "next_question",
                  input: {},
                },
              ],
              stop_reason: "tool_use",
            },
            {
              content: [{ type: "text", text: "The next question." }],
              stop_reason: "end_turn",
            },
          ],
        },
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
    expect(lines).toContainEqual({ type: "text", text: "The next question." });
    expect(lines.at(-1)).toEqual({ type: "done" });
  });
});

describe("the recorded talks' part two, against the real server", () => {
  const REST = "Use the recommended answer for the rest.";

  type Question = NonNullable<PlanPart["question"]>;

  test.each(RECORDINGS.map((recording) => [recording.id, recording] as const))(
    "%s plays through both taps, the Worker applies each, and each turn offers the next line",
    async (_, recording) => {
      const { deps, server } = makeDeps({
        driver: recordedDriver([recording]),
      });
      // What the page keeps between turns.
      const page = {
        talk: [] as { role: "visitor" | "chat"; text: string }[],
        script: null as Record<string, unknown> | null,
        answers: null as Answers | null,
        question: null as Question | null,
      };
      const turns: {
        lines: Record<string, unknown>[];
        tap: Record<string, unknown> | null;
        before: { script: unknown; answers: unknown };
      }[] = [];
      for (const [index, turn] of recording.turns.entries()) {
        page.talk.push({ role: "visitor", text: turn.visitor });
        const answer = page.question?.answers.find(
          (one) => one.label === turn.visitor,
        );
        const tap =
          turn.visitor === REST
            ? { rest: true }
            : page.question !== null && answer !== undefined
              ? { question: page.question.id, choice: answer.id }
              : null;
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
        turns.push({ lines, tap, before });
        // Each turn ends well, and offers the recording's next line.
        expect(lines.at(-1), `turn ${String(index)}`).toEqual({
          type: "done",
        });
        const next = recording.turns[index + 1]?.visitor;
        expect(ofType(lines, "suggest"), `turn ${String(index)}`).toEqual(
          next === undefined ? [] : [{ type: "suggest", replies: [next] }],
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
      }

      // The last three turns are part two: right, a tap, and the rest.
      const [right, tapped, rest] = turns.slice(-3);
      if (right === undefined || tapped === undefined || rest === undefined) {
        throw new Error("The recording has no part two.");
      }

      // The picture is right: the count is the server's, and a question is asked.
      expect(right.tap).toBeNull();
      const counted = ofType(right.lines, "plan")[0] as {
        total: number;
        answered: number;
      };
      expect(counted.answered).toBe(0);
      expect(
        ofType(right.lines, "text")
          .map((line) => String(line.text))
          .join(""),
      ).toContain(
        `Now let's plan for what can go wrong. There are ${String(counted.total)} questions. Each takes a tap.`,
      );
      expect(ofType(right.lines, "question")).toHaveLength(1);

      // Each tap is applied by the Worker first, with what the page carried,
      // and only then does the model call next_question.
      for (const [turn, tool] of [
        [tapped, "answer_question"],
        [rest, "answer_rest"],
      ] as const) {
        expect(turn.tap).not.toBeNull();
        const tape = ofType(turn.lines, "tool").filter(
          (line) => line.phase === "end",
        );
        expect(tape.map((line) => [line.tool, line.ok])).toEqual([
          [tool, true],
          ["next_question", true],
        ]);
      }
      expect(server.calls("answer_question")).toHaveLength(1);
      expect(server.calls("answer_question")[0]?.params.arguments).toEqual({
        ...tapped.before,
        ...tapped.tap,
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
      const byVisitor = Object.values(final).filter(
        (one) => one.by === "visitor",
      );
      expect(byVisitor).toHaveLength(1);
      expect(ofType(rest.lines, "question")).toEqual([]);
      expect(
        ofType(rest.lines, "text")
          .map((line) => String(line.text))
          .join(""),
      ).toContain(
        "Your failure plan is complete. Every trouble is under Break it, and each one plays.",
      );

      // The recording holds only the model's words and its next_question.
      for (const turn of recording.turns.slice(-3)) {
        const used = turn.replies.flatMap((reply) =>
          reply.content.flatMap((block) =>
            block.type === "tool_use" ? [block.name] : [],
          ),
        );
        expect(used).toEqual(["next_question"]);
      }
    },
  );
});
