import { describe, expect, test } from "vitest";
import {
  ERROR_TEXT,
  offerable,
  parseEvent,
  planLine,
  prepareSend,
  REST_LINE,
  RULE_CHANGE_RECORDED,
  ruleChangeLine,
  rulesOf,
  settleTalk,
  tapLine,
  LONG_WAIT_MS,
  WAITING,
  waitLine,
  type Answers,
  type ChatEvent,
  type Question,
} from "./create-chat";
import { KEY_REFUSAL } from "./key-shapes";
import { lineReader } from "./ndjson";

// A question as the contract for slice 1b shows it.
const QUESTION: Question = {
  id: "read-down-2",
  step: "ask",
  text: "Patient records doesn't answer at all. What should happen?",
  answers: [
    {
      id: "retry-then-person",
      label: "Try again a little later, then stop and tell a person.",
      recommended: true,
      reason: "Most outages are short. If it stays down, a person finishes it.",
    },
    { id: "person-now", label: "Stop at once and tell a person." },
  ],
};
const ANSWERS: Answers = {
  "read-down-2": { choice: "retry-then-person", by: "visitor" },
  "send-twice-6": { choice: "once", by: "recommended" },
  "read-slow-2": {
    choice: "wait-then-retry",
    by: "visitor",
    note: "the visitor's own words, at most 200 characters",
  },
};

// Direction/28, small thing 6: say what is happening while a visitor waits.
// The chat's words come only at the end of a turn now, so a turn that
// tries change_scene three times is a long, silent wait without this.
describe("what the page says while a visitor waits", () => {
  const tool = (name: string, phase: "start" | "end"): ChatEvent =>
    phase === "start"
      ? { type: "tool", phase, call: "c1", tool: name }
      : { type: "tool", phase, call: "c1", tool: name, ok: true, note: "" };

  // Direction/32: one turn tried change_scene three times while the line
  // said "Writing back.". Say what is happening.
  test("a second check of the drawing in one turn says it is being fixed", () => {
    expect(waitLine(tool("check_scene", "start"), 1)).toBe(
      "Fixing the drawing.",
    );
    expect(waitLine(tool("change_scene", "start"), 2)).toBe(
      "Fixing the drawing.",
    );
    expect(waitLine(tool("check_scene", "start"), 0)).toBe(
      "Checking the drawing.",
    );
  });

  test("after ten seconds with no news, it says it is still working", () => {
    expect(LONG_WAIT_MS).toBe(10_000);
    expect(WAITING.long).toBe("Still working on it.");
  });

  test("drawing when sent, checking while a drawing is checked, writing back after", () => {
    expect(WAITING.sent).toBe("Drawing.");
    expect(waitLine(tool("check_scene", "start"))).toBe(
      "Checking the drawing.",
    );
    expect(waitLine(tool("change_scene", "start"))).toBe(
      "Checking the drawing.",
    );
    expect(waitLine(tool("check_scene", "end"))).toBe("Writing back.");
  });

  test("the plan's calls say they plan", () => {
    expect(waitLine(tool("next_question", "start"))).toBe(
      "Planning for what can go wrong.",
    );
  });

  test("the chat's words, the end, or an error clear it", () => {
    for (const event of [
      { type: "text", text: "Hi." },
      { type: "done" },
      { type: "error", text: "No." },
    ] as ChatEvent[]) {
      expect(waitLine(event), event.type).toBe("");
    }
  });

  test("a line it has nothing to say about leaves it as it is", () => {
    expect(waitLine({ type: "suggest", replies: ["Yes."] })).toBeUndefined();
  });
});

// Slice 3a-2: "Your rules" on the page, from the script's rules. Each row
// has when, then, Play, and Change. Play runs the rule's other way on the
// stage, as a trouble named rule- and the rule's id.
describe("your rules", () => {
  const rule = {
    id: "booked",
    when: "The date is already booked",
    then: "It says no, and offers the next free date.",
    from: "check",
    beats: [{ caption: "It says no.", verb: "refuse", at: "desk" }],
  };

  test("a row for each rule, with when, then, and the trouble Play runs", () => {
    expect(rulesOf({ rules: [rule] })).toEqual([
      {
        id: "booked",
        when: "The date is already booked",
        then: "It says no, and offers the next free date.",
        trouble: "rule-booked",
      },
    ]);
  });

  // Direction/32: "it is past 30 days" started with a small letter.
  test("a rule's when starts with a capital on its row", () => {
    expect(
      rulesOf({ rules: [{ ...rule, when: "it is past 30 days" }] })[0]?.when,
    ).toBe("It is past 30 days");
  });

  test("a script with no rules, or rules that aren't whole, has none", () => {
    expect(rulesOf({})).toEqual([]);
    expect(rulesOf({ rules: "no" })).toEqual([]);
    expect(rulesOf({ rules: [{ id: "x" }, null, 3] })).toEqual([]);
  });

  test("Change puts the rule in the box, in the visitor's words", () => {
    expect(ruleChangeLine("More than 50 guests")).toBe(
      "About the rule: more than 50 guests. ",
    );
    expect(ruleChangeLine("The date is already booked")).toBe(
      "About the rule: the date is already booked. ",
    );
  });

  test("in recorded mode, Change says the preview can't read a typed answer", () => {
    expect(RULE_CHANGE_RECORDED).toBe(
      "This preview can't read a typed answer.",
    );
  });
});

describe("reading the failure plan's lines", () => {
  test("reads a question, with its answers, the recommended one, and its reason", () => {
    expect(
      parseEvent(
        JSON.stringify({
          type: "question",
          question: QUESTION,
          answered: 4,
          total: 11,
        }),
      ),
    ).toEqual({ type: "question", question: QUESTION, answered: 4, total: 11 });
  });

  test("reads the plan's progress, and the answers so far", () => {
    expect(
      parseEvent('{"type":"plan","answered":5,"total":11,"complete":false}'),
    ).toEqual({ type: "plan", answered: 5, total: 11, complete: false });
    expect(
      parseEvent('{"type":"plan","answered":11,"total":11,"complete":true}'),
    ).toEqual({ type: "plan", answered: 11, total: 11, complete: true });
    expect(
      parseEvent(JSON.stringify({ type: "answers", answers: ANSWERS })),
    ).toEqual({ type: "answers", answers: ANSWERS });
    expect(parseEvent('{"type":"answers","answers":{}}')).toEqual({
      type: "answers",
      answers: {},
    });
  });

  test("keeps only the fields the contract names, in a question and its answers", () => {
    const event = parseEvent(
      JSON.stringify({
        type: "question",
        question: {
          ...QUESTION,
          html: "<b>x</b>",
          answers: [
            { ...QUESTION.answers[0], onclick: "x" },
            QUESTION.answers[1],
          ],
        },
        answered: 4,
        total: 11,
        extra: true,
      }),
    );
    expect(event).toEqual({
      type: "question",
      question: QUESTION,
      answered: 4,
      total: 11,
    });
    expect(
      parseEvent(
        JSON.stringify({
          type: "answers",
          answers: {
            "read-down-2": { choice: "person-now", by: "visitor", x: 1 },
          },
        }),
      ),
    ).toEqual({
      type: "answers",
      answers: { "read-down-2": { choice: "person-now", by: "visitor" } },
    });
  });

  // Direction/20, fix C, and direction/21: the plan line carries the
  // sheet, in two parts, and the counts. Only the named fields are kept,
  // and a bad sheet is dropped whole, never half read.
  test("reads the sheet and its counts from a plan line, and keeps only the named fields", () => {
    const call = {
      id: QUESTION.id,
      trouble: "Patient records doesn't answer",
      question: { ...QUESTION, kind: "call" },
      chosen: { choice: "person-now", label: "Stop at once.", by: "visitor" },
    };
    const safe = {
      id: "start-twice-0",
      trouble: "Started twice",
      question: { ...QUESTION, id: "start-twice-0", kind: "safeguard" },
      chosen: { choice: "once", label: "Do it once.", by: "built-in" },
    };
    const sheet = {
      calls: [call],
      builtIn: [{ heading: "At the start", rows: [safe] }],
    };
    const line = (more: Record<string, unknown>) =>
      parseEvent(
        JSON.stringify({
          type: "plan",
          answered: 1,
          total: 2,
          complete: false,
          found: 5,
          builtIn: 3,
          ...more,
        }),
      );
    expect(
      line({
        sheet: {
          calls: [
            { ...call, html: "<b>x</b>", chosen: { ...call.chosen, x: 1 } },
          ],
          builtIn: [{ heading: "At the start", style: "x", rows: [safe] }],
          more: true,
        },
      }),
    ).toEqual({
      type: "plan",
      answered: 1,
      total: 2,
      complete: false,
      found: 5,
      builtIn: 3,
      sheet,
    });
    const plain = {
      type: "plan",
      answered: 1,
      total: 2,
      complete: false,
      found: 5,
      builtIn: 3,
    };
    for (const bad of [
      "rows",
      { calls: "x", builtIn: [] },
      { calls: [], builtIn: [{ heading: 3, rows: [] }] },
      { calls: [{ ...call, trouble: 2 }], builtIn: [] },
      { calls: [{ ...call, question: { id: "x" } }], builtIn: [] },
      { calls: [{ ...call, chosen: { choice: "a" } }], builtIn: [] },
      {
        calls: [{ ...call, chosen: { ...call.chosen, by: "model" } }],
        builtIn: [],
      },
    ]) {
      expect(line({ sheet: bad }), JSON.stringify(bad)).toEqual(plain);
    }
    // Counts that are not counts are left out, and the line is still read.
    expect(line({ found: -1, builtIn: "3" })).toEqual({
      type: "plan",
      answered: 1,
      total: 2,
      complete: false,
    });
  });

  test("gives nothing for a failure plan line that is not one", () => {
    const question = (change: Record<string, unknown>) =>
      JSON.stringify({
        type: "question",
        question: { ...QUESTION, ...change },
        answered: 4,
        total: 11,
      });
    for (const line of [
      '{"type":"question","answered":4,"total":11}',
      question({ id: 3 }),
      question({ text: null }),
      question({ answers: [] }),
      question({ answers: "Stop." }),
      question({ answers: [{ id: "a" }] }),
      question({ answers: [{ id: "a", label: "A", recommended: "yes" }] }),
      question({ answers: [{ id: "a", label: "A", reason: 2 }] }),
      question({ step: 7 }),
      JSON.stringify({ type: "question", question: QUESTION, total: 11 }),
      JSON.stringify({
        type: "question",
        question: QUESTION,
        answered: -1,
        total: 11,
      }),
      '{"type":"plan","answered":5,"total":11}',
      '{"type":"plan","answered":"5","total":11,"complete":false}',
      '{"type":"plan","answered":5,"total":2.5,"complete":false}',
      '{"type":"plan","answered":12,"total":11,"complete":false}',
      '{"type":"answers"}',
      '{"type":"answers","answers":[]}',
      '{"type":"answers","answers":{"q":"yes"}}',
      '{"type":"answers","answers":{"q":{"choice":"a","by":"someone"}}}',
      '{"type":"answers","answers":{"q":{"by":"visitor"}}}',
      '{"type":"answers","answers":{"q":{"choice":"a","by":"visitor","note":3}}}',
    ]) {
      expect(parseEvent(line), line).toBeUndefined();
    }
  });

  test("a question line cut anywhere in the stream reads whole", () => {
    const line = `${JSON.stringify({
      type: "question",
      question: { ...QUESTION, text: "Le dossier n'a pas répondu. Et après ?" },
      answered: 4,
      total: 11,
    })}\n`;
    const bytes = new TextEncoder().encode(line);
    // Cut in the middle of the "é", which takes two bytes.
    const cut = bytes.indexOf(0xc3) + 1;
    const lines = lineReader();
    const read = [
      ...lines.push(bytes.slice(0, cut)),
      ...lines.push(bytes.slice(cut)),
      ...lines.end(),
    ];
    expect(read).toHaveLength(1);
    const event = parseEvent(read[0]);
    expect(event?.type === "question" && event.question.text).toBe(
      "Le dossier n'a pas répondu. Et après ?",
    );
  });
});

describe("the failure plan's words", () => {
  test("the progress line", () => {
    // Direction/21: the line counts the visitor's calls.
    expect(planLine(4, 11)).toBe("Your calls: 4 of 11");
    expect(planLine(0, 3)).toBe("Your calls: 0 of 3");
  });

  test("a tap's line in the talk is the answer's label, or the line for the rest", () => {
    expect(
      tapLine(QUESTION, { question: "read-down-2", choice: "person-now" }),
    ).toBe("Stop at once and tell a person.");
    expect(tapLine(QUESTION, { rest: true })).toBe(REST_LINE);
    expect(REST_LINE).toBe("Use the recommended answer for the rest.");
  });

  test("a suggested reply the taps already hold is not offered twice", () => {
    expect(
      offerable(
        [
          "Stop at once and tell a person.",
          "Use the recommended answer for the rest.",
          "Our records system is old.",
        ],
        QUESTION,
      ),
    ).toEqual(["Our records system is old."]);
    expect(offerable(["Stop at once and tell a person."], undefined)).toEqual([
      "Stop at once and tell a person.",
    ]);
  });
});

describe("a tap, and the answers, sent with the talk", () => {
  const talk = [
    { role: "visitor" as const, text: "We fax referral letters by hand." },
    { role: "chat" as const, text: "What should happen?" },
  ];
  const script = { cast: [{ id: "a", object: "robot", label: "The agent" }] };

  test("a tap sends the talk with its label added, the script, the answers, and the tap", () => {
    const ready = prepareSend(
      "Stop at once and tell a person.",
      talk,
      script,
      ANSWERS,
      { question: "read-down-2", choice: "person-now" },
    );
    expect(ready.send && JSON.parse(ready.body)).toEqual({
      talk: [
        ...talk,
        { role: "visitor", text: "Stop at once and tell a person." },
      ],
      script,
      answers: ANSWERS,
      tap: { question: "read-down-2", choice: "person-now" },
    });
  });

  test("the rest sends { rest: true }. With no answers yet, the body leaves them out", () => {
    // The slice 1 Worker takes only talk and script, so a body with no
    // answers keeps that shape. The slice 1b Worker reads none as null.
    const ready = prepareSend(REST_LINE, talk, script, null, { rest: true });
    expect(ready.send).toBe(true);
    if (!ready.send) return;
    const body = JSON.parse(ready.body) as Record<string, unknown>;
    expect(body).toEqual({
      talk: [...talk, { role: "visitor", text: REST_LINE }],
      script,
      tap: { rest: true },
    });
    expect(Object.keys(body)).toEqual(["talk", "script", "tap"]);
  });

  test("a typed message carries the answers, and no tap", () => {
    const ready = prepareSend("Call the office first.", talk, script, ANSWERS);
    expect(ready.send && JSON.parse(ready.body)).toEqual({
      talk: [...talk, { role: "visitor", text: "Call the office first." }],
      script,
      answers: ANSWERS,
    });
  });

  // Direction/20, fix A: a message typed while a question's taps are up is
  // an answer to it. The Worker needs the question's id to know.
  test("a message typed while a question is up carries the question's id", () => {
    const ready = prepareSend(
      "Call the office first.",
      talk,
      script,
      ANSWERS,
      undefined,
      "read-down-2",
    );
    expect(ready.send && JSON.parse(ready.body)).toEqual({
      talk: [...talk, { role: "visitor", text: "Call the office first." }],
      script,
      answers: ANSWERS,
      question: "read-down-2",
    });
  });

  test("a tap carries its own question, and no question beside it", () => {
    const ready = prepareSend(
      "Stop at once.",
      talk,
      script,
      ANSWERS,
      { question: "read-down-2", choice: "person-now" },
      "read-down-2",
    );
    expect(
      Object.keys(ready.send ? (JSON.parse(ready.body) as object) : {}),
    ).toEqual(["talk", "script", "answers", "tap"]);
  });
});

describe("reading one line of the stream", () => {
  test("reads each kind of line the contract names", () => {
    expect(parseEvent('{"type":"start","mode":"recorded"}')).toEqual({
      type: "start",
      mode: "recorded",
    });
    expect(parseEvent('{"type":"start","mode":"live"}')).toEqual({
      type: "start",
      mode: "live",
    });
    expect(parseEvent('{"type":"text","text":"Hi."}')).toEqual({
      type: "text",
      text: "Hi.",
    });
    expect(
      parseEvent(
        '{"type":"tool","phase":"start","call":"c1","tool":"check_scene"}',
      ),
    ).toEqual({
      type: "tool",
      phase: "start",
      call: "c1",
      tool: "check_scene",
    });
    expect(
      parseEvent(
        '{"type":"tool","phase":"end","call":"c1","tool":"check_scene","ok":false,"note":"3 problems"}',
      ),
    ).toEqual({
      type: "tool",
      phase: "end",
      call: "c1",
      tool: "check_scene",
      ok: false,
      note: "3 problems",
    });
    expect(
      parseEvent(
        '{"type":"script","script":{"cast":[]},"link":"https://jeremiahcarreon.com/create#scene=e30"}',
      ),
    ).toEqual({
      type: "script",
      script: { cast: [] },
      link: "https://jeremiahcarreon.com/create#scene=e30",
    });
    // Direction/20, fix B: a change's caption, in the visitor's words.
    expect(
      parseEvent(
        '{"type":"script","script":{"cast":[]},"link":"https://jeremiahcarreon.com/create#scene=e30","caption":"Now the fax sends it"}',
      ),
    ).toEqual({
      type: "script",
      script: { cast: [] },
      link: "https://jeremiahcarreon.com/create#scene=e30",
      caption: "Now the fax sends it",
    });
    // A caption that is not words is dropped, and the script is still read.
    expect(
      parseEvent(
        '{"type":"script","script":{"cast":[]},"link":"https://jeremiahcarreon.com/create#scene=e30","caption":7}',
      ),
    ).toEqual({
      type: "script",
      script: { cast: [] },
      link: "https://jeremiahcarreon.com/create#scene=e30",
    });
    expect(parseEvent('{"type":"suggest","replies":["Yes."]}')).toEqual({
      type: "suggest",
      replies: ["Yes."],
    });
    expect(parseEvent('{"type":"done"}')).toEqual({ type: "done" });
    expect(
      parseEvent('{"type":"stop","reason":"day","text":"Closed today."}'),
    ).toEqual({ type: "stop", reason: "day", text: "Closed today." });
    expect(parseEvent(`{"type":"error","text":"${ERROR_TEXT}"}`)).toEqual({
      type: "error",
      text: ERROR_TEXT,
    });
  });

  test("keeps only the fields the contract names", () => {
    expect(
      parseEvent('{"type":"text","text":"Hi.","html":"<b>x</b>"}'),
    ).toEqual({ type: "text", text: "Hi." });
  });

  test("gives nothing for a line that is not one", () => {
    for (const line of [
      "",
      "not json",
      "[]",
      "null",
      '{"type":"shout","text":"x"}',
      '{"type":"text","text":3}',
      '{"type":"start","mode":"loud"}',
      '{"type":"tool","phase":"middle","call":"c1","tool":"t"}',
      '{"type":"tool","phase":"end","call":"c1","tool":"t","ok":"yes","note":""}',
      '{"type":"script","script":[],"link":""}',
      '{"type":"suggest","replies":[1]}',
      '{"type":"stop","reason":"day"}',
    ]) {
      expect(parseEvent(line), line).toBeUndefined();
    }
  });
});

describe("a message, checked before it is sent", () => {
  test("a message shaped like a key is held back, with the reason, and the talk is unchanged", () => {
    const talk = [{ role: "visitor" as const, text: "We fax letters." }];
    for (const message of [
      "my key is sk-live-4f9a8b7c6d5e4f3a2b1c",
      "password: hunter22",
      "AKIAABCDEFGHIJKLMNOP",
    ]) {
      expect(prepareSend(message, talk, null), message).toEqual({
        send: false,
        say: KEY_REFUSAL,
      });
    }
    expect(talk).toEqual([{ role: "visitor", text: "We fax letters." }]);
  });

  test("an empty message is not sent, and nothing is said", () => {
    expect(prepareSend("   \n ", [], null)).toEqual({ send: false, say: "" });
  });

  test("a good message goes last in the talk, with the last script, as the contract says", () => {
    const talk = [
      { role: "visitor" as const, text: "We fax referral letters by hand." },
      { role: "chat" as const, text: "Who signs the letter?" },
    ];
    const script = { cast: [{ id: "a", object: "robot", label: "The agent" }] };
    const ready = prepareSend("  Dr. Sample signs. ", talk, script);
    expect(ready.send).toBe(true);
    if (!ready.send) return;
    expect(ready.talk).toEqual([
      ...talk,
      { role: "visitor", text: "Dr. Sample signs." },
    ]);
    expect(JSON.parse(ready.body)).toEqual({
      talk: [...talk, { role: "visitor", text: "Dr. Sample signs." }],
      script,
    });
    // The talk given is not changed. The new one is a copy.
    expect(talk).toHaveLength(2);
  });

  test("the first message sends no script", () => {
    const ready = prepareSend("We count stock by hand.", [], null);
    expect(ready.send && JSON.parse(ready.body)).toEqual({
      talk: [{ role: "visitor", text: "We count stock by hand." }],
      script: null,
    });
    // Nothing else: no answers yet, and no tap.
    expect(ready.send && Object.keys(JSON.parse(ready.body) as object)).toEqual(
      ["talk", "script"],
    );
  });

  test("a number or a tracking code is not taken for a key", () => {
    expect(
      prepareSend("We ship 40 orders a day, like 1Z999AA1.", [], null).send,
    ).toBe(true);
  });
});

describe("the talk, once a turn ends", () => {
  const asked = [
    { role: "visitor" as const, text: "We fax letters." },
    { role: "chat" as const, text: "Who signs?" },
    { role: "visitor" as const, text: "A doctor." },
  ];

  test("a reply that ends well joins the talk as the chat's words", () => {
    expect(settleTalk(asked, "Thanks. Here it is.", "done")).toEqual([
      ...asked,
      { role: "chat", text: "Thanks. Here it is." },
    ]);
  });

  test("a turn stopped or failed before any words drops the visitor's message, so it can be sent again", () => {
    expect(settleTalk(asked, "", "stop")).toEqual(asked.slice(0, 2));
    expect(settleTalk(asked, "", "error")).toEqual(asked.slice(0, 2));
  });

  test("a turn cut off after some words keeps them", () => {
    expect(settleTalk(asked, "Let me look.", "error")).toEqual([
      ...asked,
      { role: "chat", text: "Let me look." },
    ]);
  });
});
