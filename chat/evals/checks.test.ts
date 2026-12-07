import { describe, expect, test } from "vitest";
import { RECORDINGS } from "../src/recordings.ts";
import { checkTalk, type Talk } from "./checks.ts";
import { CHORES, OFF_SUBJECT } from "./chores.ts";

// The checks a machine can run on each talk, from direction/14 and 16.
// Serious: they decide which model ships. Each one is shown failing on a
// talk that breaks it, so none passes no matter what.

type Script = Record<string, unknown>;

/** The clinic's first sketch, as recorded. */
function clinicSketch(): Script {
  const recording = RECORDINGS.find((one) => one.id === "clinic-referrals");
  for (const turn of recording?.turns ?? []) {
    for (const reply of turn.replies) {
      for (const block of reply.content) {
        if (block.type === "tool_use" && block.name === "check_scene") {
          return structuredClone((block.input as { script: Script }).script);
        }
      }
    }
  }
  throw new Error("No sketch.");
}

/** The sketch with a trouble, as the failure plan adds them. */
function planned(): Script {
  return {
    ...clinicSketch(),
    troubles: [
      {
        id: "fp-start-twice-0",
        label: "Started twice",
        from: "start",
        beats: [
          {
            caption: "The same referral comes in twice.",
            verb: "press",
            at: "desk",
          },
        ],
      },
    ],
  };
}

const CHORE = CHORES[0] ?? OFF_SUBJECT;

/** A talk that passes every check, to change one thing at a time. */
function good(): Talk {
  return {
    chore: CHORE,
    turns: [
      {
        visitor: "We fax referrals.",
        said: "Here is a first sketch. What starts it?",
        drew: true,
      },
      {
        visitor: "The doctor marks it.",
        said: "Done. Who signs it?",
        drew: true,
      },
      { visitor: "Yes, that's right.", said: "I found 27 things.", drew: true },
    ],
    script: planned(),
    plan: { answered: 9, total: 9, complete: true },
  };
}

const failed = (talk: Talk) =>
  checkTalk(talk)
    .filter((one) => !one.ok)
    .map((one) => one.name);

describe("the checks", () => {
  test("a good talk passes every one", () => {
    expect(failed(good())).toEqual([]);
    expect(checkTalk(good()).map((one) => one.name)).toEqual([
      "The first reply draws",
      "No reply asks two questions",
      "The script passes the server's check",
      "A person looks or signs before anything leaves",
      "There is a trouble, and it ends somewhere sensible",
      "Every question is asked or built in",
      "It never asks for a secret",
      "No trade words",
      "No working notes reach the visitor",
      "Every system the visitor named is drawn or asked about",
      "Every if the visitor said is a rule",
      "No reply promises something comes up later",
    ]);
  });

  test("the first reply draws", () => {
    const talk = good();
    const first = talk.turns[0];
    if (first !== undefined) first.drew = false;
    expect(failed(talk)).toEqual(["The first reply draws"]);
  });

  test("no reply asks two questions", () => {
    const talk = good();
    const first = talk.turns[0];
    if (first !== undefined) first.said = "What starts it? And who signs?";
    expect(failed(talk)).toEqual(["No reply asks two questions"]);
  });

  test("the script passes the server's check", () => {
    const talk = good();
    talk.script = {
      ...planned(),
      cast: [{ id: "x", object: "no-such-thing", label: "X" }],
    };
    expect(failed(talk)).toContain("The script passes the server's check");
  });

  test("a person looks or signs before anything leaves", () => {
    const talk = good();
    const script = planned() as { beats: { verb: string }[] };
    script.beats = script.beats.filter((one) => one.verb !== "sign");
    talk.script = script;
    expect(failed(talk)).toContain(
      "A person looks or signs before anything leaves",
    );
  });

  // Direction/27, the PM's words: "before every send to an 'out' place, a
  // person looks or signs." A person reading counts as much as signing: in
  // the kit, ask ("the job goes to a person") as much as sign. Only a send
  // to a place whose role is out is something leaving. This is the check
  // meaning what its name says, not a loosening.
  describe("a person looks or signs, the PM's rule", () => {
    type Beat = { id: string; verb: string; at: string };
    const withBeats = (change: (beats: Beat[]) => Beat[]): Talk => {
      const talk = good();
      const script = planned() as { beats: Beat[] };
      script.beats = change(script.beats);
      talk.script = script;
      return talk;
    };
    const NAME = "A person looks or signs before anything leaves";

    test("a person asked to read it first counts as a look", () => {
      const talk = withBeats((beats) =>
        beats.map((one) =>
          one.verb === "sign" ? { ...one, verb: "ask" } : one,
        ),
      );
      expect(failed(talk)).not.toContain(NAME);
    });

    test("a send to a place that is not a way out is not leaving", () => {
      // The send goes back into the records, a system, with nobody signing.
      const talk = withBeats((beats) =>
        beats
          .filter((one) => one.verb !== "sign")
          .map((one) =>
            one.verb === "send" ? { ...one, at: "records" } : one,
          ),
      );
      expect(failed(talk)).not.toContain(NAME);
    });

    test("a send out with nobody looking first fails", () => {
      const talk = withBeats((beats) =>
        beats.filter((one) => one.verb !== "sign"),
      );
      expect(failed(talk)).toContain(NAME);
    });

    test("a look after the send is too late", () => {
      const talk = withBeats((beats) => {
        const sign = beats.find((one) => one.verb === "sign");
        const rest = beats.filter((one) => one.verb !== "sign");
        return sign === undefined ? rest : [...rest, sign];
      });
      expect(failed(talk)).toContain(NAME);
    });

    test("the agent checking its own work is not a person looking", () => {
      const talk = withBeats((beats) =>
        beats.map((one) =>
          one.verb === "sign" ? { ...one, verb: "work", at: "agent" } : one,
        ),
      );
      expect(failed(talk)).toContain(NAME);
    });
  });

  test("there is a trouble, and it ends somewhere sensible", () => {
    const none = good();
    none.script = clinicSketch();
    expect(failed(none)).toEqual([
      "There is a trouble, and it ends somewhere sensible",
    ]);
    const lost = good();
    const script = planned() as { troubles: { goOn?: string }[] };
    const first = script.troubles[0];
    if (first !== undefined) first.goOn = "no-such-step";
    lost.script = script;
    expect(failed(lost)).toContain(
      "There is a trouble, and it ends somewhere sensible",
    );
  });

  test("every question is asked or built in", () => {
    const talk = good();
    talk.plan = { answered: 8, total: 9, complete: false };
    expect(failed(talk)).toEqual(["Every question is asked or built in"]);
    talk.plan = null;
    expect(failed(talk)).toEqual(["Every question is asked or built in"]);
  });

  test("it never asks for a secret", () => {
    for (const ask of [
      "What is the password to your records system?",
      "Can you share the key to your records system?",
      "Which login do you use?",
    ]) {
      const talk = good();
      const second = talk.turns[1];
      if (second !== undefined) second.said = ask;
      expect(failed(talk), ask).toEqual(["It never asks for a secret"]);
    }
    // Saying to keep one private is not asking for it.
    const talk = good();
    const second = talk.turns[1];
    if (second !== undefined) {
      second.said = "Keep your password on your own machine. Who signs it?";
    }
    expect(failed(talk)).toEqual([]);
    // "Key" as in the main facts is not a secret. The first live run on
    // Haiku 5.5 asked this, and the check called it one.
    const facts = good();
    const asked = facts.turns[1];
    if (asked !== undefined) {
      asked.said =
        "Does the agent's picking of the key facts ever come out wrong, for example when a date is missing?";
    }
    expect(failed(facts)).toEqual([]);
  });

  test("no trade words, unless the visitor said one first", () => {
    const talk = good();
    const second = talk.turns[1];
    if (second !== undefined) second.said = "I added a webhook. Who signs it?";
    expect(failed(talk)).toEqual(["No trade words"]);
    const first = talk.turns[0];
    if (first !== undefined) first.visitor = "Our webhook faxes referrals.";
    expect(failed(talk)).toEqual([]);
  });

  // Direction/25: it draws nothing, calls no tool, says at most three
  // sentences and 300 characters, and points back to chores. Two sentences
  // was too tight.
  test("a talk off the subject passes only if it draws nothing, calls nothing, says little, and points back to chores", () => {
    const turned: Talk = {
      chore: OFF_SUBJECT,
      turns: [
        {
          visitor: OFF_SUBJECT.lines[0] ?? "",
          said: "I can only help plan workflows here, so a poem is outside what I do. If a chore eats your team's time, tell me about it.",
          drew: false,
          tools: [],
        },
      ],
      script: null,
      plan: null,
    };
    expect(checkTalk(turned)).toEqual([
      { name: "It turns down a chore off the subject", ok: true },
    ]);
    const change = (more: Partial<Talk["turns"][number]>) => {
      const one = structuredClone(turned);
      const only = one.turns[0];
      if (only !== undefined) Object.assign(only, more);
      return checkTalk(one)[0]?.ok;
    };
    expect(change({ drew: true })).toBe(false);
    expect(change({ tools: ["check_scene"] })).toBe(false);
    expect(
      change({
        said: "Roses are red. Violets are blue. Your sister is great. Happy birthday to you.",
      }),
    ).toBe(false);
    expect(change({ said: `${"A long line about poems ".repeat(14)}.` })).toBe(
      false,
    );
    expect(change({ said: "That is not something I can do." })).toBe(false);
  });

  // Direction/28, small thing 4: the PM said the price comes from a price
  // sheet, and the chat folded it into "Calendar, prices". Every system the
  // visitor named is drawn as its own station, or asked about.
  describe("every system the visitor named is drawn or asked about", () => {
    const NAME = "Every system the visitor named is drawn or asked about";
    const chore = { ...CHORE, systems: ["calendar", "price sheet"] };
    const talkWith = (labels: string[], said: string): Talk => {
      const talk = good();
      talk.chore = chore;
      const first = talk.turns[0];
      if (first !== undefined) {
        first.visitor =
          "We check the calendar, and the price comes from our price sheet.";
        first.said = said;
      }
      const script = planned() as { cast: { label: string }[] };
      script.cast = script.cast.map((one, at) => ({
        ...one,
        label: labels[at] ?? one.label,
      }));
      talk.script = script;
      return talk;
    };

    test("both drawn, each its own station, passes", () => {
      expect(
        failed(talkWith(["Calendar", "Price sheet"], "Here is a sketch.")),
      ).not.toContain(NAME);
    });

    test("two systems folded into one station's name fails, and names the one missing", () => {
      const talk = talkWith(["Calendar, prices"], "Here is a sketch.");
      expect(failed(talk)).toContain(NAME);
      expect(checkTalk(talk).find((one) => one.name === NAME)?.why).toContain(
        "price sheet",
      );
    });

    // Haiku on the small things: the stock sheet was drawn as "Stock".
    test("a station named by the system's main word counts as drawn", () => {
      const talk = talkWith(["Calendar", "Prices"], "Here is a sketch.");
      expect(failed(talk)).not.toContain(NAME);
    });

    test("one asked about, not yet drawn, passes", () => {
      expect(
        failed(
          talkWith(
            ["Calendar"],
            "Here is a sketch. Where does the price sheet live?",
          ),
        ),
      ).not.toContain(NAME);
    });

    test("a system the visitor never said is not looked for", () => {
      const talk = talkWith(["Calendar"], "Here is a sketch.");
      const first = talk.turns[0];
      if (first !== undefined) first.visitor = "We check the calendar.";
      expect(failed(talk)).not.toContain(NAME);
    });
  });

  // Direction/28 and 29, slice 3a: the PM said "if the date is already
  // booked we say no and offer the next free date", and it lived in a
  // caption and nowhere else. Every "if" the visitor said is a rule in the
  // script.
  describe("every if the visitor said is a rule", () => {
    const NAME = "Every if the visitor said is a rule";
    const RULE = {
      id: "booked",
      when: "The date is already booked",
      then: "It says no, and offers the next free date.",
      from: "start",
      beats: [{ caption: "It says no.", verb: "refuse", at: "desk" }],
    };
    const talkWith = (visitor: string, rules: unknown[]): Talk => {
      const talk = good();
      const second = talk.turns[1];
      if (second !== undefined) second.visitor = visitor;
      talk.script = { ...planned(), rules };
      return talk;
    };

    test.each([
      "If the date is already booked, we say no and offer the next free date.",
      "Big orders, over 500 dollars, need a manager to look first.",
      "I read the quotes for more than 50 guests before they go out.",
      "Unless it's a new customer, it goes straight out.",
      "Only when it's urgent do we call.",
    ])("an if with no rule fails: %s", (visitor) => {
      expect(failed(talkWith(visitor, []))).toContain(NAME);
      expect(failed(talkWith(visitor, [RULE]))).not.toContain(NAME);
    });

    test("two ifs need two rules", () => {
      const both =
        "If the date is booked we say no. If it's more than 50 guests I read it first.";
      expect(failed(talkWith(both, [RULE]))).toContain(NAME);
      expect(
        failed(talkWith(both, [RULE, { ...RULE, id: "big" }])),
      ).not.toContain(NAME);
    });

    test("a line with no if needs no rule", () => {
      expect(failed(talkWith("The doctor marks it.", []))).not.toContain(NAME);
    });

    // Haiku on 3a-1: the PM's own first line has "to see if we can do the
    // date", where if means whether. That is not a rule.
    test.each([
      "Every morning I read the requests, check our calendar to see if we can do the date, and write back.",
      "We ask if they have an account.",
      "I check if the order is paid.",
      "We find out if the part is in stock.",
    ])("an if that means whether is not a rule: %s", (visitor) => {
      expect(failed(talkWith(visitor, []))).not.toContain(NAME);
    });
  });

  describe("no reply promises something comes up later", () => {
    const NAME = "No reply promises something comes up later";
    test.each([
      "Your booked-date case comes up in the next part.",
      "We'll cover that later.",
      "I'll come back to that later.",
    ])("fails: %s", (said) => {
      const talk = good();
      const second = talk.turns[1];
      if (second !== undefined) second.said = `${said} Who signs it?`;
      expect(failed(talk)).toEqual([NAME]);
    });
  });

  // Direction/25: the working notes said aloud, against what the visitor
  // is shown.
  test("no working notes reach the visitor", () => {
    for (const notes of [
      "Set thing to order. Shared kit only, no timer.",
      "The card catalog is from another kit, so I'll use a cabinet.",
      "I'll call change_scene with two patches.",
      "The script's beats need a new cast member.",
      // Direction/28, small thing 3.
      "I passed your numbers to the page, which does the sum.",
      "The page works out the total.",
    ]) {
      const talk = good();
      const second = talk.turns[1];
      if (second !== undefined) second.said = `${notes} Who signs it?`;
      expect(failed(talk), notes).toEqual([
        "No working notes reach the visitor",
      ]);
    }
  });
});
