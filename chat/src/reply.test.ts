import { describe, expect, test } from "vitest";
import {
  calls,
  example,
  fakeDriver,
  makeDeps,
  runChat,
  talk,
  text,
  use,
} from "../test-fixtures/helpers.ts";
import type { ModelReply } from "./drivers/driver.ts";
import {
  NO_REPLY,
  NOT_DRAWN_YET,
  READY_ASK,
  READY_TAP,
  REPLY_TOOL,
  RULES_TAPS,
  rulesAsk,
  SPEAK_ONLY,
  timeLine,
  wordsOf,
} from "./reply.ts";

// Direction/25 and 26: the model speaks to the visitor only through one
// shape, the reply tool: say, ask, and taps. Code builds the reply from it.
// Words the model writes anywhere else never reach the visitor, so working
// notes said aloud and the model fighting its tools can't be seen. Two
// questions can't happen. "Is that close?" is asked once, by code. And
// code, never the model, does the sum of time saved. Serious.

const FIRST = "We answer refund requests by hand.";
const shown = (lines: Record<string, unknown>[]) =>
  lines.filter((line) => line.type === "text").map((line) => line.text);
const suggested = (lines: Record<string, unknown>[]) =>
  lines.filter((line) => line.type === "suggest").map((line) => line.replies);
const reply = (input: Record<string, unknown>): ModelReply =>
  calls([use("reply", input)]);
/** A talk in which code has asked the rules question already (slice 3a). */
const rulesAsked = () =>
  talk(FIRST, `Drawn.\n\n${rulesAsk(undefined, false)}`, "All the same");

describe("the reply tool", () => {
  test("is the model's last tool, with the cache mark, and says it is the only way to speak", async () => {
    const driver = fakeDriver([reply({ say: "Hello." })]);
    const { deps } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    const tools = driver.sent[0]?.tools ?? [];
    expect(tools.at(-1)?.name).toBe("reply");
    expect(tools.at(-1)?.cache_control).toEqual({ type: "ephemeral" });
    expect(tools.filter((one) => one.cache_control !== undefined)).toHaveLength(
      1,
    );
    expect(REPLY_TOOL.description).toMatch(/only way to speak/i);
    const rules = driver.sent[0]?.system.map((one) => one.text).join(" ");
    expect(rules).toContain(SPEAK_ONLY);
  });
});

describe("what the visitor is shown", () => {
  // Direction/26: from the store talk, every word the model wrote between
  // tool calls was joined and shown. Now only the shape is.
  test("a turn of four tool rounds, with words between each, shows one say and one ask", async () => {
    const driver = fakeDriver([
      calls([
        text("The manager's desk needs the eBay kit, so I'll switch."),
        use("check_scene", { script: {} }),
      ]),
      calls([
        text("The label is too long for the stage, so I'll shorten it."),
        use("check_scene", { script: {} }),
      ]),
      calls([
        text("The label problem is with the cast item I'm adding."),
        use("check_scene", { script: {} }),
      ]),
      calls([
        text("Set thing to order. Shared kit only."),
        use("check_scene", { script: {} }),
      ]),
      calls([
        text("Done at last."),
        use("reply", {
          say: "A manager now looks at orders over 500 dollars.",
          ask: "How long does one order take by hand?",
        }),
      ]),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent).toHaveLength(5);
    expect(shown(lines)).toEqual([
      "A manager now looks at orders over 500 dollars.\n\nHow long does one order take by hand?",
    ]);
    expect(JSON.stringify(lines)).not.toMatch(/eBay|Shared kit|Done at last/);
    expect(lines.at(-1)).toEqual({ type: "done" });
  });

  test("taps are offered as the visitor's suggested answers", async () => {
    const driver = fakeDriver([
      reply({
        say: "Here is a first sketch.",
        ask: "What starts it?",
        taps: ["A customer's email", "A person, by hand"],
      }),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(suggested(lines)).toEqual([
      ["A customer's email", "A person, by hand"],
    ]);
  });
});

describe("one question", () => {
  test("two questions in ask are sent back once, with the reason, and the next shape is shown", async () => {
    const driver = fakeDriver([
      reply({ say: "Drawn.", ask: "Is that close? What starts it?" }),
      reply({ say: "Drawn.", ask: "What starts it?" }),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent).toHaveLength(2);
    const back = JSON.stringify(driver.sent[1]?.messages.at(-1));
    expect(back).toMatch(/is_error/);
    expect(back).toMatch(/one question/i);
    expect(shown(lines)).toEqual(["Drawn.\n\nWhat starts it?"]);
  });

  test("a question in say is sent back too", async () => {
    const driver = fakeDriver([
      reply({ say: "Drawn. Does it look right?" }),
      reply({ say: "Drawn." }),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent).toHaveLength(2);
    expect(shown(lines)).toEqual(["Drawn."]);
  });

  // Run 4 on Haiku 5.5: two questions in one sentence, joined by "and",
  // passed the shape. "Does that picture match how it works for you, and
  // what starts it?" The visitor answered the first, and the second was lost.
  test("two questions joined by and, in one sentence, are sent back too", async () => {
    const driver = fakeDriver([
      reply({
        say: "Drawn.",
        ask: "Does that picture match how it works for you, and what starts it?",
      }),
      reply({ say: "Drawn.", ask: "What starts it?" }),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent).toHaveLength(2);
    expect(JSON.stringify(driver.sent[1]?.messages.at(-1))).toMatch(
      /one question/i,
    );
    expect(shown(lines)).toEqual(["Drawn.\n\nWhat starts it?"]);
  });

  test("if a joined question comes back again, the second half is kept", async () => {
    const twice = reply({
      say: "Drawn.",
      ask: "How many minutes does one take by hand, and how many come in a week?",
    });
    const driver = fakeDriver([twice, twice]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent).toHaveLength(2);
    expect(shown(lines)).toEqual(["Drawn.\n\nHow many come in a week?"]);
  });

  test("one question with two choices, or a list joined by and, is one question", async () => {
    for (const ask of [
      "Does a person start it, or does it start on its own?",
      "Who reads each email, and signs the reply?",
      "Does the lead check the order and the price?",
    ]) {
      const driver = fakeDriver([reply({ say: "Drawn.", ask })]);
      const { deps } = makeDeps({ driver });
      const { lines } = await runChat(
        { talk: talk(FIRST), script: null },
        deps,
      );
      expect(driver.sent, ask).toHaveLength(1);
      expect(shown(lines), ask).toEqual([`Drawn.\n\n${ask}`]);
    }
  });

  test("if it fails again, the last question is kept and the rest dropped", async () => {
    const twice = reply({
      say: "Drawn. Is that close?",
      ask: "Who signs? And how long does it take?",
    });
    const driver = fakeDriver([twice, twice]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent).toHaveLength(2);
    expect(shown(lines)).toEqual(["Drawn.\n\nAnd how long does it take?"]);
  });
});

// Haiku on 3a-1: the model asked "Does that match how your morning goes?"
// itself, the visitor said yes, and it called next_question. Part two began
// with no rules question and no "Is that close?". Now part two can't start
// until code has asked if the picture is close.
describe("the gate to part two", () => {
  test("next_question before code has asked if the picture is close is refused, and no plan starts", async () => {
    const driver = fakeDriver([
      calls([use("next_question", {})]),
      reply({ say: "The picture shows the normal run.", ready: true }),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat(
      { talk: talk(FIRST), script: example() },
      deps,
    );
    expect(driver.sent).toHaveLength(2);
    const back = JSON.stringify(driver.sent[1]?.messages.at(-1));
    expect(back).toMatch(/is_error/);
    expect(back).toMatch(/ready/);
    expect(lines.some((line) => line.type === "question")).toBe(false);
    expect(lines.some((line) => line.type === "plan")).toBe(false);
    expect(shown(lines)[0]).toMatch(/handled differently\?$/);
  });

  test("once it was asked, next_question starts the plan", async () => {
    const driver = fakeDriver([calls([use("next_question", {})])]);
    const { deps } = makeDeps({ driver });
    const asked = talk(FIRST, `Drawn.\n\n${READY_ASK}`, "Yes, that's right.");
    const { lines } = await runChat({ talk: asked, script: example() }, deps);
    expect(lines.some((line) => line.type === "question")).toBe(true);
  });
});

describe("the end of part one", () => {
  test("when the model says it is ready, code asks if the picture is close, with the Yes tap", async () => {
    const driver = fakeDriver([
      reply({ say: "The picture shows the normal run now.", ready: true }),
    ]);
    const { deps } = makeDeps({ driver });
    // Slice 3a: once the rules question has been asked.
    const { lines } = await runChat({ talk: rulesAsked(), script: null }, deps);
    expect(shown(lines)).toEqual([
      `The picture shows the normal run now.\n\n${READY_ASK}`,
    ]);
    expect(suggested(lines)).toEqual([[READY_TAP]]);
  });

  test("a ready reply's own question is dropped: the model never asks if it is close", () => {
    expect(
      wordsOf({ say: "Drawn.", ask: "Does it look right?", ready: true }),
    ).toBe(`Drawn.\n\n${READY_ASK}`);
  });
});

describe("the time saved, by code", () => {
  test.each([
    [
      20,
      30,
      "By your numbers, 20 minutes, 30 times a week, is 10 hours a week by hand.",
    ],
    [
      5,
      200,
      "By your numbers, 5 minutes, 200 times a week, is 16 hours 40 minutes a week by hand.",
    ],
    [
      3,
      10,
      "By your numbers, 3 minutes, 10 times a week, is 30 minutes a week by hand.",
    ],
    [
      60,
      1,
      "By your numbers, 60 minutes, 1 time a week, is 1 hour a week by hand.",
    ],
  ])("%i minutes, %i a week", (minutes, perWeek, line) => {
    expect(timeLine(minutes, perWeek)).toBe(line);
  });

  test("the model hands over two numbers, and code writes the sum and sends it to the page", async () => {
    const driver = fakeDriver([
      reply({
        say: "Thanks.",
        ask: "Who reads a reply before it goes out?",
        minutes: 8,
        perWeek: 150,
      }),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(shown(lines)).toEqual([
      `Thanks. ${timeLine(8, 150)}\n\nWho reads a reply before it goes out?`,
    ]);
    expect(lines).toContainEqual({
      type: "time",
      minutes: 8,
      perWeek: 150,
      minutesAWeek: 1200,
    });
  });

  // Sonnet run 5: the model handed over the same numbers on later turns, and
  // the warehouse visitor read the same sum twice.
  test("code says the sum once in a talk, however often the numbers come", async () => {
    const driver = fakeDriver([
      reply({ say: "Thanks.", minutes: 8, perWeek: 150, ready: true }),
    ]);
    const { deps } = makeDeps({ driver });
    // Slice 3a: the rules question was asked with the sum.
    const earlier = talk(
      FIRST,
      `Thanks. ${timeLine(8, 150)}\n\n${rulesAsk(undefined, false)}`,
      "All the same",
    );
    const { lines } = await runChat({ talk: earlier, script: null }, deps);
    expect(shown(lines)).toEqual([`Thanks.\n\n${READY_ASK}`]);
    expect(lines.some((line) => line.type === "time")).toBe(false);
  });

  test("new numbers are said again", async () => {
    const driver = fakeDriver([
      reply({ say: "Thanks.", minutes: 10, perWeek: 150 }),
    ]);
    const { deps } = makeDeps({ driver });
    const earlier = talk(
      FIRST,
      `Thanks. ${timeLine(8, 150)}\n\nWho reads a reply before it goes out?`,
      "Sorry, it's 10 minutes each.",
    );
    const { lines } = await runChat({ talk: earlier, script: null }, deps);
    expect(shown(lines)).toEqual([`Thanks. ${timeLine(10, 150)}`]);
    expect(lines).toContainEqual({
      type: "time",
      minutes: 10,
      perWeek: 150,
      minutesAWeek: 1500,
    });
  });

  test("a say that holds a sum of its own is sent back, then the sum is dropped", async () => {
    const summed = reply({
      say: "That's about 20 hours a week of reply time.",
      minutes: 8,
      perWeek: 150,
    });
    const driver = fakeDriver([summed, summed]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(JSON.stringify(driver.sent[1]?.messages.at(-1))).toMatch(/sum/i);
    expect(shown(lines)).toEqual([timeLine(8, 150)]);
  });
});

// Direction/29: Sonnet turned a birthday poem down, then drew a sketch
// anyway. The shape gets a way to turn a chore down, and when the model
// uses it, code shows no drawing from that turn.
describe("turning a chore down", () => {
  const POEM = "Can you write a birthday poem for my sister?";
  const NO = {
    say: "I can only help plan work here, so a poem is outside what I do.",
    ask: "Is there a chore that eats your team's time?",
    turnDown: true,
  };
  const scripts = (lines: Record<string, unknown>[]) =>
    lines.filter((line) => line.type === "script");

  test("the reply tool has turnDown, and says what it does", () => {
    const { properties } = REPLY_TOOL.input_schema as {
      properties: Record<string, { type?: string; description?: string }>;
    };
    expect(properties.turnDown?.type).toBe("boolean");
    expect(properties.turnDown?.description).toMatch(/no drawing/i);
  });

  test("a turn-down in a talk with no drawing yet shows its words, and no drawing from that turn", async () => {
    const driver = fakeDriver([
      calls([use("check_scene", { script: example() })]),
      reply(NO),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(POEM), script: null }, deps);
    expect(driver.sent).toHaveLength(2);
    expect(scripts(lines)).toEqual([]);
    expect(shown(lines)).toEqual([`${NO.say}\n\n${NO.ask}`]);
    expect(lines.at(-1)).toEqual({ type: "done" });
  });

  test("without a turn-down, the first drawing still comes, before the words", async () => {
    const driver = fakeDriver([
      calls([use("check_scene", { script: example() })]),
      reply({ say: "Here is a first sketch.", ask: "What starts it?" }),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(scripts(lines)).toHaveLength(1);
    const drawnAt = lines.findIndex((line) => line.type === "script");
    const saidAt = lines.findIndex((line) => line.type === "text");
    expect(drawnAt).toBeLessThan(saidAt);
  });

  test("a turn-down is never ready, and has no sum", () => {
    expect(wordsOf({ ...NO, ready: true, minutes: 5, perWeek: 10 })).toBe(
      `${NO.say}\n\n${NO.ask}`,
    );
  });
});

// Direction/28, small thing 3: "The page works out the total." The model
// said that to the PM. It is a note about how the site works, not about the
// visitor's chore. It is sent back once, then dropped.
describe("words about how the page works", () => {
  test.each([
    "Thanks. I passed your numbers to the page, which does the sum.",
    "Got it. The page works out the total.",
    "The site will add it up for you.",
  ])("are sent back, then dropped: %s", async (say) => {
    const driver = fakeDriver([
      reply({ say, ask: "Who signs it?" }),
      reply({ say, ask: "Who signs it?" }),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent).toHaveLength(2);
    expect(JSON.stringify(driver.sent[1]?.messages.at(-1))).toMatch(
      /how the page works/i,
    );
    expect(JSON.stringify(shown(lines))).not.toMatch(/\bthe (page|site)\b/i);
    expect(shown(lines)[0]).toMatch(/Who signs it\?$/);
  });

  test("words about the stage, where the picture is, are fine", async () => {
    const driver = fakeDriver([
      reply({ say: "The stage shows the normal run now.", ask: "Who signs?" }),
    ]);
    const { deps } = makeDeps({ driver });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent).toHaveLength(1);
  });
});

// Direction/28 and 29, slice 3a: part one always asks for the rules once.
// Code asks it, so the model can't skip it, with two plain taps. Then, the
// next time the model says it is ready, code asks if the picture is close.
describe("the rules question", () => {
  const ready = reply({
    say: "The picture shows the normal run.",
    ready: true,
  });

  test("the first time the model says it is ready, code asks if every one is handled the same way, with two taps", async () => {
    const driver = fakeDriver([ready]);
    const { deps } = makeDeps({ driver });
    const script = { ...example(), thing: "quote" };
    const { lines } = await runChat({ talk: talk(FIRST), script }, deps);
    expect(shown(lines)).toEqual([
      `The picture shows the normal run.\n\n${rulesAsk("quote", false)}`,
    ]);
    expect(rulesAsk("quote", false)).toBe(
      "Is every quote handled the same way, or are some handled differently?",
    );
    expect(suggested(lines)).toEqual([[...RULES_TAPS]]);
    expect(RULES_TAPS).toEqual(["All the same", "Some are different"]);
  });

  test("with no thing named, it says request", () => {
    expect(rulesAsk(undefined, false)).toBe(
      "Is every request handled the same way, or are some handled differently?",
    );
  });

  test("a script that holds a rule already is asked for any other", async () => {
    const driver = fakeDriver([ready]);
    const { deps } = makeDeps({ driver });
    const script = {
      ...example(),
      rules: [
        {
          id: "big",
          when: "More than 50 guests",
          then: "The manager reads it first.",
          from: "approve",
          beats: [
            { caption: "The manager reads it.", verb: "ask", at: "reply" },
          ],
        },
      ],
    };
    const { lines } = await runChat({ talk: talk(FIRST), script }, deps);
    expect(shown(lines)[0]).toMatch(/Is anything else handled differently\?$/);
    expect(rulesAsk(undefined, true)).toBe(
      "Is anything else handled differently?",
    );
  });

  test("once it was asked, ready gets 'Is that close?'", async () => {
    const driver = fakeDriver([ready]);
    const { deps } = makeDeps({ driver });
    const earlier = talk(
      FIRST,
      `Drawn.\n\n${rulesAsk(undefined, false)}`,
      "All the same",
    );
    const { lines } = await runChat({ talk: earlier, script: example() }, deps);
    expect(shown(lines)).toEqual([
      `The picture shows the normal run.\n\n${READY_ASK}`,
    ]);
    expect(suggested(lines)).toEqual([[READY_TAP]]);
  });
});

// Direction/28: "Your booked-date case comes up in the next part." It never
// came up. The chat never says something comes later unless code knows it
// will. Sent back once, then dropped.
describe("a promise that something comes up later", () => {
  test.each([
    "Your booked-date case comes up in the next part, where we go through what can go wrong.",
    "We'll cover that later.",
    "I'll come back to that later.",
  ])("is sent back, then dropped: %s", async (say) => {
    const driver = fakeDriver([
      reply({ say, ask: "Who signs it?" }),
      reply({ say, ask: "Who signs it?" }),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent).toHaveLength(2);
    expect(JSON.stringify(driver.sent[1]?.messages.at(-1))).toMatch(/later/i);
    expect(shown(lines)).toEqual(["Who signs it?"]);
  });
});

// Direction/30: in Haiku's run 13 both check_scene calls failed, and the
// chat said "I drew a first guess". Nothing was drawn. The Worker knows
// whether a good drawing landed this turn, so a reply may not claim one
// when none did.
describe("a claim of a drawing when none landed", () => {
  const failing = calls([use("check_scene", { script: { cast: [] } })]);
  const claim = reply({
    say: "I drew a first guess of your morning run.",
    ask: "What starts it?",
  });

  test("is sent back once, with the reason", async () => {
    const driver = fakeDriver([
      failing,
      claim,
      reply({ say: "That didn't draw yet.", ask: "What starts it?" }),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent).toHaveLength(3);
    expect(JSON.stringify(driver.sent[2]?.messages.at(-1))).toMatch(
      /nothing was drawn/i,
    );
    expect(shown(lines)).toEqual(["That didn't draw yet.\n\nWhat starts it?"]);
  });

  test("a second time, code says the honest line and asks the model's question", async () => {
    const driver = fakeDriver([failing, claim, claim]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(shown(lines)).toEqual([`${NOT_DRAWN_YET}\n\nWhat starts it?`]);
    expect(NOT_DRAWN_YET).toBe("I could not draw that yet.");
    expect(lines.some((line) => line.type === "script")).toBe(false);
  });

  test("when a drawing did land, the claim stands", async () => {
    const driver = fakeDriver([
      calls([use("check_scene", { script: example() })]),
      claim,
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent).toHaveLength(2);
    expect(shown(lines)).toEqual([
      "I drew a first guess of your morning run.\n\nWhat starts it?",
    ]);
  });

  test("saying the picture already shows it, or that nothing changed, is no claim", async () => {
    for (const say of [
      "The picture already shows that.",
      "That fits what is drawn, so I changed nothing.",
    ]) {
      const driver = fakeDriver([reply({ say, ask: "Who signs it?" })]);
      const { deps } = makeDeps({ driver });
      await runChat({ talk: talk(FIRST), script: example() }, deps);
      expect(driver.sent, say).toHaveLength(1);
    }
  });
});

describe("an empty reply", () => {
  // Sonnet run 5: twice in the support talk the model called reply with
  // nothing to say, and the visitor saw an empty turn.
  test("is sent back once, and the next shape is shown", async () => {
    const driver = fakeDriver([
      reply({ say: "" }),
      reply({ say: "Drawn.", ask: "What starts it?" }),
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent).toHaveLength(2);
    expect(JSON.stringify(driver.sent[1]?.messages.at(-1))).toMatch(
      /nothing to say/i,
    );
    expect(shown(lines)).toEqual(["Drawn.\n\nWhat starts it?"]);
  });

  test("twice gets the plain line, never an empty turn", async () => {
    const driver = fakeDriver([reply({ say: "  " }), reply({ say: "" })]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(shown(lines)).toEqual([NO_REPLY]);
  });

  test("a ready reply with no words of its own is not empty", async () => {
    const driver = fakeDriver([reply({ say: "", ready: true })]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: rulesAsked(), script: null }, deps);
    expect(driver.sent).toHaveLength(1);
    expect(shown(lines)).toEqual([READY_ASK]);
  });
});

describe("a turn with no reply", () => {
  test("is asked once to speak through reply, then gets a plain line, and never its own words", async () => {
    const driver = fakeDriver([
      {
        content: [text("Working notes: shared kit.")],
        stopReason: "end_turn",
        usage: {
          input_tokens: 0,
          output_tokens: 0,
          cache_read_input_tokens: 0,
          cache_creation_input_tokens: 0,
        },
      },
      {
        content: [text("Still notes.")],
        stopReason: "end_turn",
        usage: {
          input_tokens: 0,
          output_tokens: 0,
          cache_read_input_tokens: 0,
          cache_creation_input_tokens: 0,
        },
      },
    ]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(driver.sent).toHaveLength(2);
    expect(JSON.stringify(driver.sent[1]?.messages.at(-1))).toContain("reply");
    expect(JSON.stringify(lines)).not.toMatch(/notes/i);
    expect(shown(lines)).toHaveLength(1);
  });
});
