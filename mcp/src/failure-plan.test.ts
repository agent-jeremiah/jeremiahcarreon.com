import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { CATALOG, kindOf, ROLES, TRADE_WORDS } from "./catalog.ts";
import * as scene from "./generated/scene.js";
import { questionsFor } from "./failure-plan.ts";
import { applyChanges } from "./patch.ts";
import { handle } from "./server.ts";

// The failure plan, from direction/16. The questions come from the server,
// not from the model's mood. The catalog holds, for each kind of step,
// what can go wrong: the question in plain words, the answers with the one
// recommended and why, the trouble each answer adds to the script, the
// part of the Laravel sample that does it, and the test there that proves
// it. Every entry must map to something the sample really does.
//
// Three tools run the plan, and keep nothing: next_question gives the next
// open question, answer_question applies one answer, and answer_rest takes
// the recommended answer for every open question.

const SAMPLE = new URL("../../samples/laravel-php/", import.meta.url);
const URL_ = "https://mcp.jeremiahcarreon.com/mcp";
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const RECORDED = new URL("../../chat/recorded/", import.meta.url);

type Answers = Record<string, { choice: string; by: string; note?: string }>;
interface Question {
  id: string;
  step: string;
  text: string;
  kind: "call" | "safeguard";
  answers: { id: string; label: string; recommended?: true; reason?: string }[];
}
interface Row {
  id: string;
  trouble: string;
  question: Question;
  chosen?: { choice: string; label: string; by: string; note?: string };
}
interface Next {
  complete: boolean;
  /** The calls answered, and how many calls there are. */
  answered: number;
  total: number;
  /** Everything that can go wrong, and how many of those are built in. */
  found: number;
  builtIn: number;
  question?: Question;
  sheet: { calls: Row[]; builtIn: { heading: string; rows: Row[] }[] };
  script: Record<string, unknown> & { troubles?: { id: string }[] };
  link: string;
}
/** Every row of the sheet: the calls, then the built-in ones. */
const rowsOf = (got: Next): Row[] => [
  ...got.sheet.calls,
  ...got.sheet.builtIn.flatMap((group) => group.rows),
];
interface Applied {
  script: Record<string, unknown> & {
    troubles?: { id: string; label: string; from: string; goOn?: string }[];
  };
  answers: Answers;
  answered: number;
  total: number;
  complete: boolean;
  link: string;
}

let id = 0;
async function call(name: string, args: unknown) {
  id += 1;
  const response = await handle(
    new Request(URL_, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "mcp-protocol-version": "2025-11-25",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    }),
  );
  const body = (await response.json()) as {
    result: { isError?: boolean; content: { text: string }[] };
  };
  const parts = body.result.content.map((one) => one.text);
  return {
    isError: body.result.isError === true,
    parts,
    text: parts.join("\n"),
  };
}

const next = async (script: unknown, answers: Answers = {}) => {
  const got = await call("next_question", { script, answers });
  expect(got.isError, got.text).toBe(false);
  return JSON.parse(got.parts[1] ?? "") as Next;
};
const answer = async (
  script: unknown,
  answers: Answers,
  question: string,
  choice: string,
  note?: string,
) => {
  const got = await call("answer_question", {
    script,
    answers,
    question,
    choice,
    ...(note === undefined ? {} : { note }),
  });
  return got;
};
const rest = async (script: unknown, answers: Answers = {}) => {
  const got = await call("answer_rest", { script, answers });
  expect(got.isError, got.text).toBe(false);
  return JSON.parse(got.parts[1] ?? "") as Applied;
};

/** A recorded talk's first sketch, from chat/recorded/. */
function sketchOf(talk: string): Record<string, unknown> {
  const recording = JSON.parse(
    readFileSync(new URL(`${talk}.json`, RECORDED), "utf8"),
  ) as {
    turns: {
      replies: {
        content: {
          type: string;
          name?: string;
          input?: { script?: unknown };
        }[];
      }[];
    }[];
  };
  for (const reply of recording.turns[0]?.replies ?? []) {
    for (const block of reply.content) {
      if (block.type === "tool_use" && block.name === "check_scene") {
        return block.input?.script as Record<string, unknown>;
      }
    }
  }
  throw new Error(`No first sketch in ${talk}.`);
}
const clinic = () => clone(sketchOf("clinic-referrals"));

/** Every question's id, in the plan's order: calls and built-in ones. */
const ids = (script: unknown) =>
  questionsFor(script as Record<string, unknown>).map((one) => one.id);

// The clinic's first sketch: its start, its patient records, its agent,
// its signature, and its way out, each with the entries that apply, and
// the two about the whole run. Slice 1c added six entries: three at each
// system it reads, and three where someone signs. Slice 1d added eight
// here: one at the system, four at the agent, and three at the way out.
// Slice 1e adds who hears, and how, at the start of every plan.
const CLINIC = 27;
// Direction/21: of those, the ones with a real choice are the visitor's
// calls. The rest have one safe answer, and are built in.
// The calls: who hears, how, the records system down, slow, or asking it
// to wait, the model down, nobody signing in time, a no, and a busy line.
const CLINIC_CALLS = 9;

/** The clinic's sketch with a trouble the visitor told the chat about. */
const clinicWithOwn = () => ({
  ...clinic(),
  troubles: [
    {
      id: "missing",
      label: "The doctor's note is missing",
      from: "pick",
      beats: [
        { caption: "The doctor's note is missing.", verb: "pick", at: "agent" },
        { caption: "It asks the front desk.", verb: "ask", at: "agent" },
      ],
    },
  ],
});

describe("the catalog", () => {
  test("each entry asks one plain question, with one to four answers, one of them recommended and why", () => {
    expect(CATALOG.length).toBeGreaterThan(0);
    const ids = new Set<string>();
    for (const entry of CATALOG) {
      expect(entry.id, entry.id).toMatch(/^[a-z][a-z-]{2,20}$/);
      expect(ids.has(entry.id), entry.id).toBe(false);
      ids.add(entry.id);
      expect(entry.question, entry.id).toMatch(/\?$/);
      expect(entry.question.split("?").length - 1, entry.id).toBe(1);
      // With "Something else", which the page adds, that is two to five.
      // Four is for how a person hears (direction/22).
      expect(entry.answers.length, entry.id).toBeGreaterThanOrEqual(1);
      expect(entry.answers.length, entry.id).toBeLessThanOrEqual(4);
      const recommended = entry.answers.filter(
        (one) => one.recommended === true,
      );
      expect(recommended, entry.id).toHaveLength(1);
      expect(recommended[0]?.reason?.length ?? 0, entry.id).toBeGreaterThan(10);
      for (const one of entry.answers) {
        expect(one.label.length, `${entry.id}/${one.id}`).toBeLessThanOrEqual(
          80,
        );
        expect(one.id, `${entry.id}/${one.id}`).toMatch(/^[a-z][a-z-]{1,30}$/);
        if (one.recommended !== true) expect(one.reason).toBeUndefined();
      }
    }
  });

  test("no trade word from our side, no em dash, no semicolon, in any question, answer, or reason", () => {
    expect(TRADE_WORDS).toEqual(
      expect.arrayContaining([
        "api",
        "webhook",
        "retry policy",
        "idempotent",
        "queue",
        "endpoint",
        "payload",
      ]),
    );
    for (const entry of CATALOG) {
      const words = [
        entry.question,
        entry.label,
        ...entry.answers.flatMap((one) => [one.label, one.reason ?? ""]),
        ...entry.answers.flatMap((one) =>
          one.trouble.map((beat) => beat.caption),
        ),
      ];
      for (const said of words) {
        for (const trade of TRADE_WORDS) {
          expect(said.toLowerCase(), `${entry.id}: ${trade}`).not.toMatch(
            new RegExp(`\\b${trade}\\b`),
          );
        }
        expect(said, entry.id).not.toMatch(/[—;]/);
      }
    }
  });

  // Direction/24, fix 5: three answers had a blank where a number goes.
  // Each now says the number the sample uses.
  test("no answer, question, label, reason, caption, or tape line leaves a blank where a number goes", () => {
    for (const entry of CATALOG) {
      const words = [
        entry.question,
        entry.label,
        ...entry.answers.flatMap((one) => [
          one.label,
          one.reason ?? "",
          ...one.trouble.flatMap((beat) => [
            beat.caption,
            ...(beat.tape ?? []),
          ]),
        ]),
      ];
      for (const said of words) {
        expect(said.toLowerCase(), entry.id).not.toMatch(
          /set time|a little later|a few times|as set\b/,
        );
      }
    }
  });

  test("the wait answers say the sample's own numbers, from its config", () => {
    const config = readFileSync(
      new URL("config/prior-auth.php", SAMPLE),
      "utf8",
    );
    const setting = (name: string) => {
      const found = new RegExp(`'${name}' => (\\d+),`).exec(config)?.[1];
      if (found === undefined) throw new Error(`No ${name} in the config.`);
      return found;
    };
    const timeout = setting("timeout_seconds");
    const longest = setting("max_wait_seconds");
    expect([timeout, longest]).toEqual(["5", "60"]);
    const labelOf = (entry: string, answer: string) =>
      CATALOG.find((one) => one.id === entry)?.answers.find(
        (one) => one.id === answer,
      )?.label;
    expect(labelOf("read-slow", "wait-then-retry")).toBe(
      `Give up on that try after ${timeout} seconds, then try once more.`,
    );
    expect(labelOf("read-slow", "wait-longer")).toBe(
      `Wait longer than ${timeout} seconds for an answer before giving up on a try.`,
    );
    expect(labelOf("read-wait", "stop-if-long")).toBe(
      `If it asks to wait more than ${longest} seconds, stop and tell a person.`,
    );
  });

  // Direction/16: "Every entry must map to something the sample really
  // does." Each answer names the file and the code in the Laravel sample
  // that does it, and the test there that proves it. Both must be there.
  test("every answer names code the Laravel sample has, and a test the sample runs", () => {
    for (const entry of CATALOG) {
      for (const one of entry.answers) {
        const where = `${entry.id}/${one.id}`;
        const file = new URL(one.code.file, SAMPLE);
        expect(existsSync(file), `${where}: ${one.code.file}`).toBe(true);
        expect(readFileSync(file, "utf8"), where).toContain(one.code.symbol);
        expect(one.code.what.length, where).toBeGreaterThan(10);
        const tests = new URL(one.test.file, SAMPLE);
        expect(existsSync(tests), `${where}: ${one.test.file}`).toBe(true);
        expect(readFileSync(tests, "utf8"), where).toContain(
          `function ${one.test.name}(`,
        );
      }
    }
  });

  test("every object in every kit has a role the plan reads", () => {
    for (const kit of scene.KITS) {
      for (const one of kit.objects) {
        expect(ROLES[one.object], `${kit.kit}: ${one.object}`).toBeDefined();
      }
    }
  });
});

describe("next_question", () => {
  // Direction/21: every entry is a safeguard or a call. A safeguard has
  // one safe answer, and is built in from the start. Nobody is asked.
  test("finds twenty-five things in the clinic's first sketch, builds in the safe ones, and asks only the calls", async () => {
    const got = await next(clinic());
    expect(got.found).toBe(CLINIC);
    expect(got.total).toBe(CLINIC_CALLS);
    expect(got.builtIn).toBe(CLINIC - CLINIC_CALLS);
    expect(got.answered).toBe(0);
    expect(got.complete).toBe(false);
    expect(got.question?.kind).toBe("call");
    expect(got.question?.answers.filter((one) => one.recommended)).toHaveLength(
      1,
    );
  });

  test("every entry is a safeguard or a call, and an entry with one answer is never asked", async () => {
    for (const entry of CATALOG) {
      expect(kindOf(entry), entry.id).toBe(
        entry.answers.length >= 2 ? "call" : "safeguard",
      );
    }
    let answers: Answers = {};
    const script = clinic();
    const asked: Question[] = [];
    for (;;) {
      const got = await next(script, answers);
      if (got.question === undefined) break;
      asked.push(got.question);
      const pick = got.question.answers[0];
      if (pick === undefined) throw new Error("No answer.");
      answers = {
        ...answers,
        [got.question.id]: { choice: pick.id, by: "visitor" },
      };
    }
    expect(asked).toHaveLength(CLINIC_CALLS);
    for (const one of asked) {
      expect(one.kind, one.id).toBe("call");
      expect(one.answers.length, one.id).toBeGreaterThanOrEqual(2);
    }
  });

  test("the safe ones are in the script from the start, and no call is until it is answered", async () => {
    const got = await next(clinic());
    const troubles = (got.script.troubles ?? []).map((one) => one.id);
    for (const group of got.sheet.builtIn) {
      for (const row of group.rows) expect(troubles).toContain(`fp-${row.id}`);
    }
    for (const row of got.sheet.calls) {
      expect(troubles).not.toContain(`fp-${row.id}`);
    }
    expect(scene.checkScript(got.script, { forLink: true })).toEqual({
      ok: true,
    });
    expect(scene.decodeScript(got.link.split("#scene=")[1] ?? "")).toEqual(
      got.script,
    );
  });

  test("names the visitor's own systems in the questions", async () => {
    const got = await next(clinic());
    const texts = rowsOf(got).map((one) => one.question.text);
    expect(texts).toHaveLength(CLINIC);
    expect(texts.some((one) => one.includes("Patient records"))).toBe(true);
    // The signing questions name who signs, not the station (direction/24,
    // fix 3). The way out is still named.
    expect(texts.some((one) => one.includes("from Fax"))).toBe(true);
    for (const one of texts) expect(one).not.toMatch(/\{|\}/);
  });

  test("asks the start's questions about where the work comes from, when the first step names it", async () => {
    const store = await next(clone(sketchOf("store-orders")));
    const start = store.sheet.builtIn.find(
      (group) => group.heading === "At the start",
    );
    expect(start?.rows.map((one) => one.question.text).join(" ")).toContain(
      "Your web store",
    );
  });

  // Direction/19: "The question is asked only where it applies."
  test("asks slice 1c's questions only where they apply: at a system read, or where someone signs", () => {
    const all = ids(clinic());
    for (const entry of [
      "read-pass",
      "read-wait",
      "read-which",
      "sign-late",
      "sign-no",
      "sign-change",
    ]) {
      expect(
        all.filter((one) => one.startsWith(`${entry}-`)),
        entry,
      ).toHaveLength(1);
    }
    // With no signature, no question about signing.
    const unsigned = clinic() as { beats: { verb: string }[] };
    unsigned.beats = unsigned.beats.filter((one) => one.verb !== "sign");
    expect(ids(unsigned).some((one) => one.startsWith("sign-"))).toBe(false);
    // The invoices read no system, so no question about a system's pass.
    expect(
      ids(sketchOf("office-invoices")).some((one) => one.startsWith("read-")),
    ).toBe(false);
  });

  // Direction/19: slice 1d's questions, each only where it applies.
  test("asks about timed runs only when the work starts on a timer", () => {
    const plain = ids(clinic());
    expect(plain.some((one) => one.startsWith("timer-"))).toBe(false);
    const timed = ids({ ...clinic(), timer: "Every Monday at 9" });
    expect(timed.filter((one) => one.startsWith("timer-"))).toEqual([
      "timer-overlap-0",
      "timer-missed-0",
    ]);
  });

  test("asks about half done only where the work goes out to a second place", () => {
    expect(ids(clinic()).some((one) => one.startsWith("send-half-"))).toBe(
      false,
    );
    const twice = clinic() as { beats: Record<string, unknown>[] };
    twice.beats.push({
      id: "file",
      title: "File a copy",
      caption: "A copy goes back to the patient records.",
      verb: "deliver",
      at: "records",
    });
    const found = ids(twice);
    expect(found.filter((one) => one.startsWith("send-half-"))).toEqual([
      `send-half-${String(twice.beats.length - 1)}`,
    ]);
  });

  test("asks the model's questions once at each agent", () => {
    const found = ids(clinic());
    for (const entry of [
      "agent-down",
      "agent-refuses",
      "agent-cost",
      "agent-sees",
    ]) {
      expect(
        found.filter((one) => one.startsWith(`${entry}-`)),
        entry,
      ).toHaveLength(1);
    }
  });

  test("says the plan is complete once every question is answered, and the model's part says so too", async () => {
    const done = await rest(clinic());
    const got = await call("next_question", {
      script: done.script,
      answers: done.answers,
    });
    const parsed = JSON.parse(got.parts[1] ?? "") as Next;
    expect(parsed).toMatchObject({
      complete: true,
      answered: CLINIC_CALLS,
      total: CLINIC_CALLS,
      found: CLINIC,
    });
    expect(parsed.question).toBeUndefined();
    expect(got.parts[0]).toMatch(/complete/i);
  });

  test("tells the model the question's number and the real count", async () => {
    const got = await call("next_question", { script: clinic(), answers: {} });
    expect(got.parts[0]).toMatch(
      new RegExp(`^Question 1 of ${String(CLINIC_CALLS)}:`),
    );
    expect(got.parts[0]).toMatch(/Recommended/);
  });
});

// Direction/20, fix C: one sheet, "Your failure plan". next_question gives
// the whole plan back, for the page to read, in its second part. The model
// never reads that part.
// Direction/21 and 22: one call comes first. Who should hear when a job
// needs a person, then how. Every "tell a person" then names that role.
describe("who hears, and how", () => {
  test("come first, in that order, as calls", async () => {
    const found = ids(clinic());
    expect(found.slice(0, 2).map((one) => one.replace(/-\d+$/, ""))).toEqual([
      "who-hears",
      "how-hears",
    ]);
    const first = await next(clinic());
    expect(first.question?.id).toBe(found[0]);
    expect(first.question?.kind).toBe("call");
    expect(first.question?.text).toBe(
      "When a referral needs a person, who should hear about it?",
    );
    const pick = first.question?.answers[0];
    if (first.question === undefined || pick === undefined)
      throw new Error("No question.");
    const second = await next(clinic(), {
      [first.question.id]: { choice: pick.id, by: "visitor" },
    });
    expect(second.question?.text).toBe("How should they hear?");
  });

  test("offer roles, never people, and the ways a small office has", async () => {
    const got = await next(clinic());
    const [who, how] = got.sheet.calls;
    expect(who?.question.answers.map((one) => one.label)).toEqual([
      "The person in charge of this.",
      "Whoever started it.",
    ]);
    expect(how?.question.answers).toEqual([
      { id: "email", label: "Email." },
      { id: "text", label: "Text." },
      { id: "chat", label: "Chat, such as Slack or Teams." },
      {
        id: "email-and-text",
        label: "Email and text.",
        recommended: true,
        reason: "Email keeps a record. A text gets seen.",
      },
    ]);
  });

  test("every trouble that tells a person names the role the visitor chose", async () => {
    const plan = await next(clinic());
    const who = plan.sheet.calls[0];
    const starter = who?.question.answers.find((one) =>
      one.label.startsWith("Whoever"),
    );
    if (who === undefined || starter === undefined) throw new Error("No who.");
    const done = await rest(clinic(), {
      [who.id]: { choice: starter.id, by: "visitor" },
    });
    const captions = JSON.stringify(
      (done.script.troubles ?? []).filter((one) => one.id.startsWith("fp-")),
    );
    expect(captions).not.toMatch(/\ba person\b/i);
    expect(captions).toContain("the person who started it");
  });
});

// Direction/28, small thing 1: "The person who started it hears" means
// nothing for a run that starts on a timer. Nobody started it. So a timed
// run is never offered an answer that names whoever started it, in who
// hears, or when the signer says no. Who hears then has one answer left,
// the person in charge, and is built in. Serious: it decides what a
// visitor is asked.
describe("a timed run", () => {
  const timed = () => ({ ...clinic(), timer: "Every Monday at 9" });
  const starterWords = /started it|both of them/i;

  test("is never offered whoever started it, nor both of them", async () => {
    const plan = await next(timed());
    for (const row of rowsOf(plan)) {
      for (const one of row.question.answers) {
        expect(one.label, row.id).not.toMatch(starterWords);
      }
    }
  });

  test("who hears is built in, as the person in charge", async () => {
    const plan = await next(timed());
    expect(plan.sheet.calls.map((one) => one.id)).not.toContain("who-hears-0");
    const who = rowsOf(plan).find((one) => one.id === "who-hears-0");
    expect(who?.question.answers.map((one) => one.id)).toEqual(["in-charge"]);
  });

  test("when the signer says no, the person in charge hears, and it is still the recommended answer", async () => {
    const plan = await next(timed());
    const no = rowsOf(plan).find((one) => one.id.startsWith("sign-no-"));
    expect(no?.question.answers).toEqual([
      expect.objectContaining({ id: "tell-in-charge", recommended: true }),
    ]);
  });

  test("a run a person starts keeps every answer", async () => {
    const plan = await next(clinic());
    const who = rowsOf(plan).find((one) => one.id === "who-hears-0");
    expect(who?.question.answers.map((one) => one.id)).toEqual([
      "in-charge",
      "starter",
    ]);
  });
});

// Direction/21: blanks become settings. Each value is an answer, with its
// own test in the sample (direction/22, test every value we offer).
describe("settings", () => {
  test("every call's default is one of its taps", async () => {
    const got = await next(clinic());
    for (const row of got.sheet.calls) {
      const recommended = row.question.answers.filter((one) => one.recommended);
      expect(recommended, row.id).toHaveLength(1);
    }
  });

  test.each([
    ["sign-late", ["After 4 hours", "After 1 day", "After 2 days"], 1],
    [
      "read-down",
      ["Try 3 times over ten minutes", "Try 5 times over an hour"],
      0,
    ],
    [
      "agent-down",
      ["Try 3 times over ten minutes", "Try 5 times over an hour"],
      0,
    ],
    [
      "send-busy",
      ["Try 3 times over ten minutes", "Try 5 times over an hour"],
      0,
    ],
  ])("%s offers its values, and recommends one", (entry, starts, best) => {
    const one = CATALOG.find((each) => each.id === entry);
    expect(one?.answers.map((each) => each.label.split(",")[0])).toEqual(
      starts,
    );
    expect(one?.answers.findIndex((each) => each.recommended)).toBe(best);
  });

  test("who hears a no: the one who started it, the one in charge, or both", () => {
    const no = CATALOG.find((each) => each.id === "sign-no");
    expect(no?.answers.map((each) => each.id)).toEqual([
      "tell-starter",
      "tell-in-charge",
      "tell-both",
    ]);
    expect(no?.answers[0]?.recommended).toBe(true);
  });

  test("a setting's value is in its trouble's caption", async () => {
    const plan = await next(clinic());
    const late = plan.sheet.calls.find((one) => one.id.startsWith("sign-late"));
    const four = late?.question.answers.find((one) =>
      one.label.startsWith("After 4 hours"),
    );
    if (late === undefined || four === undefined)
      throw new Error("No sign-late.");
    const got = await answer(clinic(), {}, late.id, four.id);
    const applied = JSON.parse(got.parts[1] ?? "") as Applied;
    const trouble = applied.script.troubles?.find(
      (one) => one.id === `fp-${late.id}`,
    ) as { beats?: { caption: string }[] } | undefined;
    expect(JSON.stringify(trouble?.beats)).toContain("4 hours");
  });
});

// Direction/21, "Words in the questions".
describe("the words in the questions", () => {
  const texts = async (script: unknown) =>
    rowsOf(await next(script)).map((one) => one.question.text);

  test.each(["clinic-referrals", "store-orders", "office-invoices"])(
    "%s: no question names a place twice",
    async (talk) => {
      const script = clone(sketchOf(talk));
      const labels = (script.cast as { label: string }[]).map(
        (one) => one.label,
      );
      for (const text of await texts(script)) {
        for (const label of labels) {
          expect(text.split(label).length - 1, text).toBeLessThanOrEqual(1);
        }
        expect(text).not.toMatch(/agent at The agent/);
      }
    },
  );

  test("a question about the work names the visitor's thing, with a or an", async () => {
    const said = await texts({ ...clinic(), thing: "referral" });
    expect(said).toContain(
      "The same referral is started twice. What should happen?",
    );
    expect(said.join(" ")).toContain("a referral");
    const invoices = await texts({ ...clinic(), thing: "invoice" });
    expect(invoices.join(" ")).toContain("an invoice");
    // With none, it is the job.
    const plain = clinic();
    delete (plain as { thing?: string }).thing;
    expect(await texts(plain)).toContain(
      "The same job is started twice. What should happen?",
    );
  });

  /** The clinic's sketch, with who signs at its signing step, if anyone. */
  const signedBy = (signer?: string) => {
    const script = clinic() as { beats: Record<string, unknown>[] };
    const sign = script.beats.find((one) => one.verb === "sign");
    if (sign === undefined) throw new Error("No signing step.");
    if (signer !== undefined) sign.signer = signer;
    return script;
  };
  /** Every caption and tape line of the plan's troubles, by trouble id. */
  const captions = async (script: unknown) => {
    const done = await rest(script);
    return Object.fromEntries(
      (
        (done.script.troubles ?? []) as unknown as {
          id: string;
          beats: { caption: string; tape?: string[] }[];
        }[]
      ).map((one) => [
        one.id.replace(/-\d+$/, ""),
        one.beats.flatMap((beat) => [beat.caption, ...(beat.tape ?? [])]),
      ]),
    );
  };

  // Direction/24, fix 3: "Nobody signs at Referral letter in time" and
  // "The person at Referral letter says no". The visitor said the doctor
  // signs.
  test("a question about signing names who signs, and never the station", async () => {
    const said = await texts(signedBy("the doctor"));
    expect(said).toEqual(
      expect.arrayContaining([
        "The doctor doesn't sign in time. What should happen?",
        "The doctor says no. What should happen?",
        "The doctor asks for a change. What should happen?",
        "Someone other than the doctor tries to sign. What should happen?",
      ]),
    );
    const plain = await texts(signedBy());
    expect(plain).toEqual(
      expect.arrayContaining([
        "The person who signs doesn't sign in time. What should happen?",
        "The person who signs says no. What should happen?",
      ]),
    );
    for (const text of [...said, ...plain]) {
      expect(text).not.toContain("at Referral letter");
      expect(text).not.toContain("person at");
    }
  });

  test("a signing trouble's captions name who signs, and so does every sign question in the three talks", async () => {
    const doctor = await captions(signedBy("the doctor"));
    expect(doctor["fp-sign-late"]).toContain(
      "The doctor doesn't sign within 1 day.",
    );
    expect(doctor["fp-sign-no"]).toContain("The doctor says no.");
    expect(doctor["fp-sign-who"]).toContain(
      "It is refused. Only the doctor may sign.",
    );
    const plain = await captions(signedBy());
    expect(plain["fp-sign-no"]).toContain("The person who signs says no.");
    // A role written with a capital still reads mid-sentence.
    const capital = await captions(signedBy("The doctor"));
    expect(capital["fp-sign-who"]).toContain(
      "It is refused. Only the doctor may sign.",
    );
    // The recordings say who signs, as the visitor did. Their changes,
    // played on the first sketch, give a step that signs with that role.
    const signers = {
      "clinic-referrals": "The doctor",
      "office-invoices": "The director or the office manager",
      "store-orders": "A manager",
    };
    for (const [talk, who] of Object.entries(signers)) {
      const recording = JSON.parse(
        readFileSync(new URL(`${talk}.json`, RECORDED), "utf8"),
      ) as {
        turns: {
          replies: {
            content: { name?: string; input?: { changes?: unknown[] } }[];
          }[];
        }[];
      };
      let script = clone(sketchOf(talk));
      for (const block of recording.turns
        .flatMap((turn) => turn.replies)
        .flatMap((reply) => reply.content)) {
        if (block.name !== "change_scene") continue;
        const changed = applyChanges(script, block.input?.changes ?? []);
        if (!changed.ok) throw new Error(`${talk}: ${changed.problem}`);
        script = changed.script;
      }
      expect(await texts(script), talk).toContain(
        `${who} says no. What should happen?`,
      );
    }
  });

  // Direction/24, fix 4: "The line at Fax is busy" is "The fax line is busy."
  test("the busy line is the way out's own: fax, email, or mail, and a plain one where there is none", async () => {
    const busy = (said: string[]) =>
      said.filter((one) => / is busy\. What should happen\?$/.test(one));
    const withWay = (way?: string) => {
      const script = clinic() as { beats: Record<string, unknown>[] };
      const send = script.beats.find((one) => one.verb === "send");
      if (send === undefined) throw new Error("No send step.");
      if (way === undefined) delete send.way;
      else send.way = way;
      return script;
    };
    expect(busy(await texts(withWay("fax")))).toEqual([
      "The fax line is busy. What should happen?",
    ]);
    expect(busy(await texts(withWay("email")))).toEqual([
      "The email service is busy. What should happen?",
    ]);
    expect(busy(await texts(withWay("mail")))).toEqual([
      "The mail service is busy. What should happen?",
    ]);
    expect(busy(await texts(withWay()))).toEqual([
      "The line out is busy. What should happen?",
    ]);
    // A system written to, with no way out, is named.
    expect(busy(await texts(clone(sketchOf("office-invoices"))))).toEqual([
      "The line to Accounting system is busy. What should happen?",
    ]);
    const fax = await captions(withWay("fax"));
    expect(fax["fp-send-busy"]?.[0]).toBe("The fax line is busy.");
  });

  // Direction/24, fix 7: the captions said "request" where the visitor's
  // own word goes.
  test("a trouble's captions and tape lines say the visitor's thing, never request, and leave no mark unfilled", async () => {
    const said = await captions({ ...clinic(), thing: "referral" });
    expect(said["fp-start-twice"]?.[0]).toBe(
      "The same referral comes in twice.",
    );
    expect(said["fp-run-stuck"]?.[0]).toMatch(/^The referral is stuck at /);
    for (const talk of [
      "clinic-referrals",
      "store-orders",
      "office-invoices",
    ]) {
      for (const [id, lines] of Object.entries(
        await captions(clone(sketchOf(talk))),
      )) {
        for (const line of lines) {
          expect(line, `${talk} ${id}`).not.toMatch(/\brequest\b/i);
          expect(line, `${talk} ${id}`).not.toMatch(/[{}]/);
        }
      }
    }
  });
});

describe("the whole plan, for the sheet", () => {
  // Direction/21: two parts. "Your calls", in the plan's order, and
  // "Built in", grouped by where it happens.
  test("built in is grouped by where it happens: the start, each system read, the agent, signing, sending, the whole run", async () => {
    const got = await next(clinic());
    expect(got.sheet.builtIn.map((one) => one.heading)).toEqual([
      "At the start",
      "At Patient records",
      "The agent",
      "Signing",
      "Sending",
      "The whole run",
    ]);
    const store = await next(clone(sketchOf("store-orders")));
    expect(store.sheet.builtIn.map((one) => one.heading)).toEqual([
      "At the start",
      "The agent",
      "At Warehouse",
      "Sending",
      "The whole run",
    ]);
  });

  test("puts 1d's timed runs at the start, and the second part of a send with sending", async () => {
    const got = await next({ ...clinic(), timer: "Every Monday at 9" });
    const where = (id: string) =>
      got.sheet.builtIn.find((group) =>
        group.rows.some((row) => row.id.startsWith(id)),
      )?.heading;
    expect(where("timer-")).toBe("At the start");
    // A sketch whose work goes out to a second place, as 1d's own test makes one.
    const twice = clinic() as { beats: Record<string, unknown>[] };
    twice.beats.push({
      id: "file",
      title: "File a copy",
      caption: "A copy goes back to the patient records.",
      verb: "deliver",
      at: "records",
    });
    const sent = await next(twice);
    const half = sent.sheet.builtIn.find((group) =>
      group.rows.some((row) => row.id.startsWith("send-half-")),
    );
    expect(half?.heading).toBe("Sending");
    // Each heading shows once, in the plan's own order.
    const headings = got.sheet.builtIn.map((group) => group.heading);
    expect(new Set(headings).size).toBe(headings.length);
    expect(headings[0]).toBe("At the start");
    expect(headings.at(-1)).toBe("The whole run");
  });

  test("holds every question once: the calls in the order they are asked, the safe ones with what happens", async () => {
    let answers: Answers = {};
    const script = clinic();
    const order: string[] = [];
    for (;;) {
      const got = await next(script, answers);
      if (got.question === undefined) break;
      order.push(got.question.id);
      const pick = got.question.answers[0];
      if (pick === undefined) throw new Error("No answer.");
      answers = {
        ...answers,
        [got.question.id]: { choice: pick.id, by: "visitor" },
      };
    }
    const got = await next(script);
    expect(got.sheet.calls.map((one) => one.id)).toEqual(order);
    expect(new Set(rowsOf(got).map((one) => one.id))).toEqual(
      new Set(ids(script)),
    );
    for (const row of got.sheet.calls) expect(row.chosen).toBeUndefined();
    for (const row of got.sheet.builtIn.flatMap((group) => group.rows)) {
      const safe = row.question.answers.find((one) => one.recommended);
      expect(row.question.kind).toBe("safeguard");
      expect(row.chosen).toEqual({
        choice: safe?.id,
        label: safe?.label,
        by: "built-in",
      });
    }
    for (const row of rowsOf(got)) {
      expect(row.trouble).not.toMatch(/\{|\}/);
      expect(row.trouble.length).toBeGreaterThan(0);
    }
    expect(rowsOf(got).map((one) => one.trouble)).toContain(
      "Missing from Patient records",
    );
    // The first call's row holds the question next_question asks.
    expect(got.sheet.calls[0]?.question).toEqual(got.question);
  });

  test("a call's row says the answer chosen, in the answer's words, and who chose it", async () => {
    const script = clinic();
    const first = (await next(script)).sheet.calls
      .map((one) => one.question)
      .find((one) => one.answers.some((pick) => pick.recommended !== true));
    const other = first?.answers.find((one) => one.recommended !== true);
    if (first === undefined || other === undefined)
      throw new Error("No answer.");
    const given = await answer(script, {}, first.id, other.id);
    const applied = JSON.parse(given.parts[1] ?? "") as Applied;
    const done = await rest(applied.script, applied.answers);
    const got = await next(done.script, done.answers);
    expect(got.complete).toBe(true);
    expect(rowsOf(got)).toHaveLength(CLINIC);
    expect(got.sheet.calls.find((one) => one.id === first.id)?.chosen).toEqual({
      choice: other.id,
      label: other.label,
      by: "visitor",
    });
    for (const row of got.sheet.calls.filter((one) => one.id !== first.id)) {
      const recommended = row.question.answers.find((one) => one.recommended);
      expect(row.chosen).toEqual({
        choice: recommended?.id,
        label: recommended?.label,
        by: "recommended",
      });
    }
  });

  // Direction/22: a typed answer that matches a catalog answer shows the
  // catalog answer in the sheet. The visitor's words stay in the talk.
  test("a typed answer's row shows the catalog answer, and not the visitor's words", async () => {
    const script = clinic();
    const first = (await next(script)).question;
    const pick = first?.answers[0];
    if (first === undefined || pick === undefined)
      throw new Error("No answer.");
    const given = await answer(
      script,
      {},
      first.id,
      pick.id,
      "Only once, please.",
    );
    const applied = JSON.parse(given.parts[1] ?? "") as Applied;
    expect(applied.answers[first.id]?.note).toBe("Only once, please.");
    const got = await next(applied.script, applied.answers);
    const mine = got.sheet.calls.find((one) => one.id === first.id);
    expect(mine?.chosen).toEqual({
      choice: pick.id,
      label: pick.label,
      by: "visitor",
    });
    expect(JSON.stringify(got.sheet)).not.toContain("Only once, please.");
  });

  test("the model's part of next_question holds none of it", async () => {
    const got = await call("next_question", { script: clinic(), answers: {} });
    expect(got.parts[0]).not.toMatch(/At the start|The whole run/);
  });
});

describe("answer_question", () => {
  test("adds the answer's trouble to the script, checked, and counts it", async () => {
    const first = await next(clinic());
    const question = first.question;
    if (question === undefined) throw new Error("No question.");
    const choice = question.answers[0]?.id ?? "";
    const got = await answer(clinic(), {}, question.id, choice);
    expect(got.isError, got.text).toBe(false);
    expect(got.parts[0]).toMatch(
      new RegExp(
        `^Recorded: .+\\. The failure plan is 1 of ${String(CLINIC_CALLS)}\\.$`,
      ),
    );
    const applied = JSON.parse(got.parts[1] ?? "") as Applied;
    expect(applied.answers).toEqual({
      [question.id]: { choice, by: "visitor" },
    });
    expect(applied.answered).toBe(1);
    const trouble = applied.script.troubles?.find(
      (one) => one.id === `fp-${question.id}`,
    );
    expect(trouble).toBeDefined();
    expect(scene.checkScript(applied.script, { forLink: true })).toEqual({
      ok: true,
    });
    expect(scene.decodeScript(applied.link.split("#scene=")[1] ?? "")).toEqual(
      applied.script,
    );
  });

  test("keeps the visitor's own words when they typed something else", async () => {
    const first = await next(clinic());
    const question = first.question;
    if (question === undefined) throw new Error("No question.");
    const choice = question.answers[0]?.id ?? "";
    const got = await answer(
      clinic(),
      {},
      question.id,
      choice,
      "Only the office manager can start one.",
    );
    const applied = JSON.parse(got.parts[1] ?? "") as Applied;
    expect(applied.answers[question.id]).toEqual({
      choice,
      by: "visitor",
      note: "Only the office manager can start one.",
    });
  });

  test("a second answer to the same question replaces its trouble, and adds none", async () => {
    const script = clinic();
    const plan = await next(script);
    const question = plan.question;
    if (question === undefined) throw new Error("No question.");
    const once = JSON.parse(
      (await answer(script, {}, question.id, question.answers[0]?.id ?? ""))
        .parts[1] ?? "",
    ) as Applied;
    const twice = JSON.parse(
      (
        await answer(
          once.script,
          once.answers,
          question.id,
          question.answers[0]?.id ?? "",
        )
      ).parts[1] ?? "",
    ) as Applied;
    expect(twice.script.troubles?.length).toBe(once.script.troubles?.length);
    expect(twice.answered).toBe(1);
  });

  test.each([
    [
      "a question the plan doesn't have",
      { question: "no-such-1", choice: "x" },
      /question/,
    ],
    [
      "an answer the question doesn't have",
      { question: "start-twice-0", choice: "never" },
      /answer/,
    ],
  ])("refuses %s, and changes nothing", async (_, args, says) => {
    const got = await call("answer_question", {
      script: clinic(),
      answers: {},
      ...args,
    });
    expect(got.isError).toBe(true);
    expect(got.parts).toHaveLength(1);
    expect(got.text).toMatch(says);
  });

  test("a note that holds a key is refused, and nothing in it is said back", async () => {
    const marked = ["sk-live", "0123456789abcdefABCDEF"].join("-");
    const got = await call("answer_question", {
      script: clinic(),
      answers: {},
      question: "start-twice-0",
      choice: "once",
      note: `Use ${marked}`,
    });
    expect(got.isError).toBe(true);
    expect(got.text).not.toContain(marked);
  });
});

describe("answer_rest", () => {
  test("takes the recommended answer for every open question, and keeps the ones given", async () => {
    const script = clinic();
    const plan = await next(script);
    const question = plan.question;
    if (question === undefined) throw new Error("No question.");
    const other = question.answers.find((one) => one.recommended !== true);
    const given: Answers =
      other === undefined
        ? {}
        : { [question.id]: { choice: other.id, by: "visitor" } };
    const done = await rest(script, given);
    expect(done.complete).toBe(true);
    expect(done.answered).toBe(CLINIC_CALLS);
    for (const [key, value] of Object.entries(done.answers)) {
      if (key in given) expect(value).toEqual(given[key]);
      else expect(value.by).toBe("recommended");
    }
    expect(scene.checkScript(done.script, { forLink: true })).toEqual({
      ok: true,
    });
  });

  // Every job's own script and every recorded sketch, with a whole failure
  // plan, must still play, fit a link, and stay inside the 24 troubles.
  test.each([
    ...scene.KITS.map((kit) =>
      kit.kit === scene.SHARED ? "prior-authorization" : kit.kit,
    ),
    "clinic-referrals",
    "store-orders",
    "office-invoices",
  ])(
    "%s, with every recommended answer, still passes the check",
    async (name) => {
      const script =
        scene.KITS.some((kit) => kit.kit === name) ||
        name === "prior-authorization"
          ? scene.visitorScript(name)
          : sketchOf(name);
      const done = await rest(script);
      expect(done.complete).toBe(true);
      expect(ids(script).length).toBeGreaterThan(3);
      expect(scene.checkScript(done.script, { forLink: true })).toEqual({
        ok: true,
      });
    },
  );
});

// Direction/20, fix A: part two's words are written by code, from the
// server's question and count, so the recorded talks hold none of them.
// The chat's part-two tests hold that the count said is the server's own.
describe("the recorded talks", () => {
  test.each(["clinic-referrals", "store-orders", "office-invoices"])(
    "%s holds no words of part two, and its last turn only asks for the plan",
    (talk) => {
      const recording = JSON.parse(
        readFileSync(new URL(`${talk}.json`, RECORDED), "utf8"),
      ) as {
        turns: {
          replies: {
            content: { type: string; name?: string; text?: string }[];
          }[];
        }[];
      };
      const said = recording.turns
        .flatMap((turn) => turn.replies)
        .flatMap((reply) => reply.content)
        .map((block) => block.text ?? "")
        .join(" ");
      expect(said).not.toMatch(/There are \d+ questions/);
      expect(said).not.toMatch(/failure plan is complete/i);
      const last = recording.turns
        .at(-1)
        ?.replies.flatMap((reply) => reply.content);
      expect(last).toEqual([
        expect.objectContaining({ type: "tool_use", name: "next_question" }),
      ]);
    },
  );

  // Direction/20, fix C: "Something is missing" from the first sketch and
  // "Missing from Patient records" from the plan were one trouble, listed
  // twice. The plan makes the troubles, so a sketch draws none.
  test.each(["clinic-referrals", "store-orders", "office-invoices"])(
    "%s draws no troubles of its own, so none is listed twice",
    (talk) => {
      const recording = JSON.parse(
        readFileSync(new URL(`${talk}.json`, RECORDED), "utf8"),
      ) as {
        turns: {
          replies: {
            content: { type: string; input?: { script?: unknown } }[];
          }[];
        }[];
      };
      const scripts = recording.turns
        .flatMap((turn) => turn.replies)
        .flatMap((reply) => reply.content)
        .flatMap((block) =>
          block.input?.script === undefined ? [] : [block.input.script],
        );
      expect(scripts.length).toBeGreaterThan(0);
      for (const script of scripts) {
        expect(script).not.toHaveProperty("troubles");
      }
    },
  );
});

describe("a plan that follows the script", () => {
  test("drops an answer whose step is gone, with its trouble, and keeps the visitor's own troubles", async () => {
    const done = await rest(clinicWithOwn());
    const changed = clone(done.script) as unknown as {
      cast: { id: string }[];
      beats: { id: string; verb: string; at: string }[];
      troubles: { id: string }[];
    };
    // The person who signs is gone from the sketch.
    changed.beats = changed.beats.filter((beat) => beat.verb !== "sign");
    const got = await next(changed, done.answers);
    expect(got.found).toBeLessThan(CLINIC);
    const after = await rest(changed, done.answers);
    const ids = (after.script.troubles ?? []).map((one) => one.id);
    expect(ids.filter((one) => one.startsWith("fp-sign-"))).toEqual([]);
    expect(ids).toContain("missing");
    expect(
      Object.keys(after.answers).every((key) => !key.startsWith("sign-")),
    ).toBe(true);
  });

  test("change_scene can take out a step that a plan's trouble starts from, and the trouble goes with it", async () => {
    const done = await rest(clinicWithOwn());
    const steps = (done.script.beats as { verb: string }[]).map(
      (one) => one.verb,
    );
    const sign = steps.indexOf("sign");
    expect(sign).toBeGreaterThan(0);
    const got = await call("change_scene", {
      script: done.script,
      changes: [{ op: "remove", path: `/beats/${String(sign)}` }],
    });
    expect(got.isError, got.text).toBe(false);
    const changed = JSON.parse(got.parts[1] ?? "") as {
      troubles: { id: string }[];
    };
    const ids = changed.troubles.map((one) => one.id);
    expect(ids.some((one) => one.startsWith("fp-sign-who"))).toBe(false);
    expect(ids).toContain("missing");
  });

  test("keeps nothing: the same call gives the same answer", async () => {
    const one = await call("next_question", { script: clinic(), answers: {} });
    const two = await call("next_question", { script: clinic(), answers: {} });
    expect(two).toEqual(one);
  });

  test.each([
    ["nothing", {}],
    ["a script that is text", { script: "x", answers: {} }],
    ["answers that are a list", { script: {}, answers: [] }],
    ["more", { script: {}, answers: {}, more: 1 }],
  ])("next_question refuses %s, and says what it takes", async (_, args) => {
    const got = await call("next_question", args);
    expect(got.isError).toBe(true);
    expect(got.text).toMatch(/takes script and answers/);
  });
});
