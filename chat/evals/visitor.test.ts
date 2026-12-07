import { describe, expect, test } from "vitest";
import { rulesAsk } from "../src/reply.ts";
import { CHORES, PICTURE_RIGHT, type Chore } from "./chores.ts";
import { nextLine, type Visitor } from "./visitor.ts";

// The visitor in a live eval, after the first two Haiku 5.5 runs. With
// fixed lines in a fixed order, the talk fell out of step: the chat asked
// about the fax number, and the visitor answered how long it takes, so "Yes,
// that's right." answered the wrong question, and part two never started.
// The visitor now answers the topic the chat asks about, from its own
// answers, and says the picture is right when the chat asks if it is, or
// when every answer is given. Still no second model. Serious: it decides
// what a live run measures.

const CHORE: Chore = {
  id: "warehouse-counts",
  trade: "warehouse",
  lines: [],
  first: "Every Friday we count the stock on three shelves.",
  answers: {
    start: "A reminder on the shared calendar starts it.",
    systems:
      "We print the shelf list from the stock system, and type the counts into it.",
    signs: "The shift lead looks over any count that is off by more than ten.",
    time: "It takes about two hours each Friday.",
  },
};

const fresh = (): Visitor => ({ given: [], turns: 0 });

describe("the visitor in a live eval", () => {
  test.each([
    ["What starts this each week, a reminder or a person?", "start"],
    ["Which system do you type the counts into?", "systems"],
    ["Who checks the counts before they go in, if anyone?", "signs"],
    ["How long does it take, and how often do you do it?", "time"],
    // Runs 4 and 5: "system" and "list" are in most questions, since they
    // name where things go. The visitor matched them first, and answered
    // about systems when the chat asked who signs. Signing now comes first,
    // then time, then the start, and systems last.
    [
      "Does a person check the counts before they go into the stock system?",
      "signs",
    ],
    [
      "Before the notes go into the customer list, does a person look them over or sign them, or do they go in straight away?",
      "signs",
    ],
    [
      "Should a person look at any order before it goes into the warehouse system, or should none of them?",
      "signs",
    ],
    ["Which system holds the shelf list?", "systems"],
    [
      "Where do the right answers about delivery times and returns live today?",
      "systems",
    ],
  ])("answers the topic the chat asks about: %s", (said, topic) => {
    const got = nextLine(CHORE, said, fresh());
    expect(got.topic).toBe(topic);
    expect(got.line).toBe(CHORE.answers?.[topic as keyof Chore["answers"]]);
  });

  test("says the picture is right when the chat asks if it looks right", () => {
    for (const said of [
      "I've drawn it. Does that look right?",
      "Is that the right shape?",
      "Does that match how it works today?",
      "Is that close to how it works?",
    ]) {
      expect(nextLine(CHORE, said, fresh()).line, said).toBe(PICTURE_RIGHT);
    }
  });

  test("gives each answer once, then says the picture is right", () => {
    const visitor = fresh();
    const lines: string[] = [];
    for (let turn = 0; turn < 6; turn += 1) {
      const got = nextLine(CHORE, "Who checks the counts?", visitor);
      lines.push(got.line);
      if (got.line === PICTURE_RIGHT) break;
    }
    // Signs first, as asked, then the rest in order, then the picture.
    expect(lines).toEqual([
      CHORE.answers?.signs,
      CHORE.answers?.start,
      CHORE.answers?.systems,
      CHORE.answers?.time,
      PICTURE_RIGHT,
    ]);
  });

  // Direction/26: mark each turn where the visitor's line did not answer
  // the question asked, so the PM can read what the model did next.
  test("says what the chat asked, and whether the line answers it", () => {
    const visitor = fresh();
    const asked = nextLine(CHORE, "Who checks the counts?", visitor);
    expect(asked).toMatchObject({
      topic: "signs",
      asked: "signs",
      answers: true,
    });
    // Asked about signing again: the visitor gives what it hasn't yet.
    const again = nextLine(CHORE, "Does the lead check every count?", visitor);
    expect(again).toMatchObject({
      topic: "start",
      asked: "signs",
      answers: false,
    });
    // A question on no topic is not answered either.
    const other = nextLine(
      CHORE,
      "Does anyone ever call the specialist first?",
      visitor,
    );
    expect(other.answers).toBe(false);
    // Asked if the picture is right, and it says so: answered.
    const right = nextLine(
      CHORE,
      "Is that close to how it works today?",
      fresh(),
    );
    expect(right).toMatchObject({ asked: "right", answers: true });
    // Saying the picture is right when it was not asked: not answered.
    const done: Visitor = {
      given: ["start", "systems", "signs", "time"],
      turns: 4,
    };
    expect(nextLine(CHORE, "Who checks the counts?", done).answers).toBe(false);
  });

  // Slice 3a: code asks the rules question once. A chore with rules answers
  // with them. One with none says they are all the same. It is never given
  // unasked.
  test("answers the rules question with its rules, or says they are all the same", () => {
    const ask = rulesAsk("count", false);
    const plain = nextLine(CHORE, ask, fresh());
    expect(plain).toMatchObject({
      line: "All the same",
      asked: "rules",
      answers: true,
    });
    const catering = CHORES.find((one) => one.id === "catering-quotes");
    if (catering === undefined) throw new Error("No catering chore.");
    const ruled = nextLine(catering, ask, fresh());
    expect(ruled.line).toBe(catering.answers?.rules);
    expect(ruled.line).toMatch(/^Some are different\. If the date/);
    // Never given unasked.
    const visitor = fresh();
    const lines: string[] = [];
    for (let turn = 0; turn < 6; turn += 1) {
      lines.push(nextLine(catering, "Tell me more?", visitor).line);
    }
    expect(lines).not.toContain(catering.answers?.rules);
  });

  test("the catering chore has the PM's two rules, in the PM's words", () => {
    const catering = CHORES.find((one) => one.id === "catering-quotes");
    expect(catering?.first).toBe(
      "Every morning I read the catering requests that came in by email overnight, check our calendar to see if we can do the date, and write back with a quote.",
    );
    expect(catering?.answers?.signs).toMatch(/more than 50 guests/);
    expect(catering?.answers?.rules).toMatch(
      /If the date is already booked, we say no and offer the next free date\./,
    );
    expect(catering?.systems).toEqual(["calendar", "price sheet"]);
  });

  test("a question on no topic gets the next answer not yet given", () => {
    const visitor = fresh();
    expect(nextLine(CHORE, "Tell me more?", visitor).line).toBe(
      CHORE.answers?.start,
    );
    expect(nextLine(CHORE, "Anything else?", visitor).line).toBe(
      CHORE.answers?.systems,
    );
  });

  test("every live chore has an answer for each topic, and names its systems", () => {
    for (const chore of CHORES) {
      expect(chore.first, chore.id).toBeDefined();
      // Direction/28: each system the visitor names is in their own words.
      expect(chore.systems?.length, chore.id).toBeGreaterThan(0);
      const said = [chore.first, ...Object.values(chore.answers ?? {})]
        .join(" ")
        .toLowerCase();
      for (const system of chore.systems ?? []) {
        expect(said, `${chore.id}: ${system}`).toContain(system);
      }
      for (const topic of ["start", "systems", "signs", "time"] as const) {
        expect(chore.answers?.[topic], `${chore.id} ${topic}`).toBeTruthy();
      }
    }
  });
});
