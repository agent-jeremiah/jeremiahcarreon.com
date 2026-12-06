import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
  type MockInstance,
} from "vitest";
import { KEY_REFUSAL } from "../../site/src/lib/key-shapes.ts";
import {
  ADDRESS,
  calls,
  example,
  fakeDriver,
  KEY,
  makeDeps,
  MARK,
  planCall,
  runChat,
  says,
  talk,
  use,
} from "../test-fixtures/helpers.ts";

// What a visitor types never leaves the turn it was sent in, except to the
// model and the server, and a key never gets that far. Each path below
// sends a marked string, then searches every event, the server's own and
// the chat's, and every console line for it.

let consoleCalls: MockInstance[] = [];

beforeEach(() => {
  consoleCalls = (
    ["log", "info", "warn", "error", "debug", "trace"] as const
  ).map((name) => vi.spyOn(console, name).mockImplementation(() => undefined));
});

afterEach(() => {
  vi.restoreAllMocks();
});

const printed = () =>
  JSON.stringify(consoleCalls.flatMap((spy) => spy.mock.calls));

describe("a key in a message", () => {
  test("in the newest message is refused, and never reaches the model, the server, a log, or an event", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps, server, events } = makeDeps({ driver });
    const { response, raw, lines } = await runChat(
      { talk: talk(`Our key is ${KEY}, can you use it?`), script: null },
      deps,
    );
    expect(response.status).toBe(200);
    expect(lines).toEqual([
      { type: "start", mode: "recorded" },
      { type: "stop", reason: "secret", text: KEY_REFUSAL },
    ]);
    expect(raw).not.toContain(KEY);
    expect(driver.sent).toHaveLength(0);
    expect(server.sent).toHaveLength(0);
    expect(events).toEqual([
      { kind: "refusal", source: "chat", outcome: "refused" },
    ]);
    expect(JSON.stringify(events)).not.toContain(KEY);
    expect(printed()).not.toContain(KEY);
  });

  test("in an earlier message is refused the same way", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps, server } = makeDeps({ driver });
    const { lines, raw } = await runChat(
      { talk: talk(`Use ${KEY}.`, "I never need one.", "Fine."), script: null },
      deps,
    );
    expect(lines.at(-1)).toEqual({
      type: "stop",
      reason: "secret",
      text: KEY_REFUSAL,
    });
    expect(raw).not.toContain(KEY);
    expect(driver.sent).toHaveLength(0);
    expect(server.sent).toHaveLength(0);
  });

  test("in the script the page sends is refused the same way", async () => {
    const script = example() as { beats: Record<string, unknown>[] };
    if (script.beats[0] !== undefined) script.beats[0].caption = `Uses ${KEY}.`;
    const driver = fakeDriver([says("Hello.")]);
    const { deps, server } = makeDeps({ driver });
    const { lines, raw } = await runChat(
      { talk: talk("We fax letters."), script },
      deps,
    );
    expect(lines.at(-1)).toEqual({
      type: "stop",
      reason: "secret",
      text: KEY_REFUSAL,
    });
    expect(raw).not.toContain(KEY);
    expect(driver.sent).toHaveLength(0);
    expect(server.sent).toHaveLength(0);
  });

  test("in the answers the page sends is refused the same way", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps, server } = makeDeps({ driver });
    const { lines, raw } = await runChat(
      {
        talk: talk("We fax letters."),
        script: example(),
        answers: {
          "read-down-2": {
            choice: "person-now",
            by: "visitor",
            note: `Our key is ${KEY}.`,
          },
        },
      },
      deps,
    );
    expect(lines.at(-1)).toEqual({
      type: "stop",
      reason: "secret",
      text: KEY_REFUSAL,
    });
    expect(raw).not.toContain(KEY);
    expect(driver.sent).toHaveLength(0);
    expect(server.sent).toHaveLength(0);
  });

  test("in a tap is refused the same way, and the tap is never applied", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps, server } = makeDeps({ driver });
    const { lines, raw } = await runChat(
      {
        talk: talk("We fax letters."),
        script: example(),
        answers: {},
        tap: { question: "read-down-2", choice: KEY },
      },
      deps,
    );
    expect(lines.at(-1)).toMatchObject({ type: "stop", reason: "secret" });
    expect(raw).not.toContain(KEY);
    expect(driver.sent).toHaveLength(0);
    expect(server.sent).toHaveLength(0);
  });

  test("is checked before any other cap, so even a long message is not counted", async () => {
    const { deps, counter } = makeDeps();
    const { lines } = await runChat(
      { talk: talk(`${KEY} ${"a".repeat(3000)}`), script: null },
      deps,
    );
    expect(lines.at(-1)).toMatchObject({ reason: "secret" });
    expect(JSON.parse(counter.held())).toMatchObject({ hits: [] });
  });
});

describe("a marked string", () => {
  const withMark = () => {
    const script = example() as { beats: Record<string, unknown>[] };
    if (script.beats[0] !== undefined)
      script.beats[0].caption = `A ${MARK} arrives.`;
    return script;
  };

  test("as the visitor's message, in the script, and as tool arguments, is in no event and no console line", async () => {
    const markedScript = withMark();
    const driver = fakeDriver([
      calls([use("check_scene", { script: markedScript })]),
      calls([
        use("change_scene", {
          changes: [
            {
              op: "replace",
              path: "/beats/1/caption",
              value: `Then ${MARK} again.`,
            },
          ],
        }),
      ]),
      says(`I drew ${MARK}.`),
    ]);
    const { deps, server, events } = makeDeps({ driver });
    const { lines } = await runChat(
      { talk: talk(`We handle ${MARK} by hand.`), script: markedScript },
      deps,
    );
    // It did go through: the model and the server saw it, and it was drawn.
    expect(JSON.stringify(driver.sent[0]?.messages)).toContain(MARK);
    expect(lines.filter((line) => line.type === "script")).toHaveLength(2);
    expect(server.events.length).toBeGreaterThan(0);
    expect(events.length).toBeGreaterThan(0);
    // And it was kept nowhere.
    expect(JSON.stringify(events)).not.toContain(MARK);
    expect(JSON.stringify(server.events)).not.toContain(MARK);
    expect(printed()).not.toContain(MARK);
    expect(printed()).not.toContain(ADDRESS);
  });

  test("in a script the check refuses is in no event, no console line, and no note on the tape", async () => {
    const script = withMark();
    if (script.beats[0] !== undefined) script.beats[0].verb = MARK;
    if (script.beats[1] !== undefined) script.beats[1].at = MARK;
    const driver = fakeDriver([
      calls([use("check_scene", { script })]),
      says("Sorry."),
    ]);
    const { deps, server, events } = makeDeps({ driver });
    const { lines } = await runChat(
      { talk: talk(`About ${MARK}.`), script: null },
      deps,
    );
    const tape = lines.filter((line) => line.type === "tool");
    expect(tape).toHaveLength(2);
    expect(JSON.stringify(tape)).not.toContain(MARK);
    expect(JSON.stringify(events)).not.toContain(MARK);
    expect(JSON.stringify(server.events)).not.toContain(MARK);
    expect(printed()).not.toContain(MARK);
  });

  // A tap never calls the model (direction/20, fix A), so the marked
  // string goes through two turns: a tap, and an answer the visitor typed.
  test("in the failure plan's answers, a tap's line, and a typed note is in no event and no console line", async () => {
    const script = example();
    const { plan } = await planCall("next_question", { script, answers: {} });
    const question = plan.question;
    const choice = question?.answers[0];
    if (question === undefined || choice === undefined) {
      throw new Error("The plan has no question.");
    }
    const answers = {
      [question.id]: {
        choice: choice.id,
        by: "visitor",
        note: `${MARK} here.`,
      },
    };
    const { plan: next } = await planCall("next_question", { script, answers });
    const open = next.question;
    const tapped = open?.answers[0];
    if (open === undefined || tapped === undefined) {
      throw new Error("The plan has no second question.");
    }
    const driver = fakeDriver([
      calls([
        use("answer_question", {
          question: open.id,
          choice: tapped.id,
          note: `We ${MARK} first.`,
        }),
      ]),
    ]);
    const { deps, server, events } = makeDeps({ driver });
    // A tap, with the marked string in its line and in the answers.
    const tap = await runChat(
      {
        talk: talk("We fax letters.", "A question.", `Tapped ${MARK}.`),
        script,
        answers,
        tap: { question: open.id, choice: tapped.id },
      },
      deps,
    );
    // An answer the visitor typed, with the marked string in its note.
    const typed = await runChat(
      {
        talk: talk("We fax letters.", "A question.", `We ${MARK} first.`),
        script,
        answers,
      },
      deps,
    );
    // It did go through: the server saw it, and the model saw the typed one.
    expect(driver.sent).toHaveLength(1);
    expect(JSON.stringify(driver.sent[0]?.messages)).toContain(MARK);
    expect(JSON.stringify(server.calls("answer_question"))).toContain(MARK);
    // And it was kept nowhere, and never put on the tape.
    const tape = [...tap.lines, ...typed.lines].filter(
      (line) => line.type === "tool",
    );
    expect(tape.length).toBeGreaterThan(0);
    expect(JSON.stringify(tape)).not.toContain(MARK);
    expect(JSON.stringify(events)).not.toContain(MARK);
    expect(JSON.stringify(server.events)).not.toContain(MARK);
    expect(printed()).not.toContain(MARK);
  });

  test("as a tool's name is in no event and never reaches the server", async () => {
    const driver = fakeDriver([
      calls([use(MARK, { script: example() })]),
      says("Sorry."),
    ]);
    const { deps, server, events } = makeDeps({ driver });
    await runChat({ talk: talk("We fax letters."), script: null }, deps);
    expect(server.calls(MARK)).toHaveLength(0);
    expect(JSON.stringify(events)).not.toContain(MARK);
    expect(printed()).not.toContain(MARK);
  });

  test("when a cap stops the turn is in no event and no console line", async () => {
    const { deps, events } = makeDeps();
    await runChat(
      { talk: talk(`${MARK} ${"a".repeat(2001)}`), script: null },
      deps,
    );
    expect(events.length).toBeGreaterThan(0);
    expect(JSON.stringify(events)).not.toContain(MARK);
    expect(printed()).not.toContain(MARK);
  });

  test("when the model fails is in no event, no console line, and not in the error line", async () => {
    const { deps, events } = makeDeps({
      driver: {
        mode: "live",
        call: () => Promise.reject(new Error(`Failed on ${MARK}`)),
      },
    });
    const { raw } = await runChat(
      { talk: talk(`About ${MARK}.`), script: null },
      deps,
    );
    expect(raw).not.toContain(MARK);
    expect(JSON.stringify(events)).not.toContain(MARK);
    expect(printed()).not.toContain(MARK);
  });
});
