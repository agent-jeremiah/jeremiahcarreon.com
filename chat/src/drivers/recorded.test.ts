import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import * as scene from "../../../mcp/src/generated/scene.js";
import { CHIPS } from "../../../site/src/data/create-chips.ts";
import { makeDeps, runChat, talk } from "../../test-fixtures/helpers.ts";
import { readRecordings } from "../../test-fixtures/read-recordings.ts";
import { CONFIG } from "../config.ts";
import { RECORDINGS } from "../recordings.ts";
import type { ModelCall, ModelMessage } from "./driver.ts";
import { driverFor } from "./index.ts";
import {
  NO_MATCH,
  parseRecording,
  placeOf,
  recordedDriver,
} from "./recorded.ts";

// The recorded driver replays saved talks. A talk picks its recording by
// its first visitor line. The turn is the visitor's messages less one, and
// the reply within it is the tool rounds already in the request.

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** The no-match line, spoken through the reply tool (direction/25). */
const NO_MATCH_SPOKEN = [
  {
    type: "tool_use",
    id: "toolu_no_match",
    name: "reply",
    input: { say: NO_MATCH },
  },
];
const FIXTURES = readRecordings(here("../../test-fixtures/recorded"));
const SAMPLE = FIXTURES[0];
if (SAMPLE === undefined) throw new Error("The test fixture is missing.");
const CHIP = SAMPLE.chip;

const call = (messages: ModelMessage[]): ModelCall => ({
  model: "claude-sonnet-5-5",
  system: [],
  tools: [],
  messages,
  maxTokens: 1500,
});

const toolRound: ModelMessage[] = [
  {
    role: "assistant",
    content: [{ type: "tool_use", id: "t1", name: "check_scene", input: {} }],
  },
  {
    role: "user",
    content: [
      {
        type: "tool_result",
        tool_use_id: "t1",
        content: "The script is good.",
      },
    ],
  },
];

describe("where a request stands", () => {
  test("the first turn, first reply", () => {
    expect(placeOf([{ role: "user", content: CHIP }])).toEqual({
      first: CHIP,
      latest: CHIP,
      turn: 0,
      reply: 0,
    });
  });

  test("the first turn, after one tool round", () => {
    expect(placeOf([{ role: "user", content: CHIP }, ...toolRound])).toEqual({
      first: CHIP,
      latest: CHIP,
      turn: 0,
      reply: 1,
    });
  });

  test("the second turn, with the script beside the newest message", () => {
    const messages: ModelMessage[] = [
      { role: "user", content: CHIP },
      { role: "assistant", content: "Who reads it?" },
      {
        role: "user",
        content: [
          { type: "text", text: "Our shift lead." },
          { type: "text", text: "The workflow as it is drawn now:\n{}" },
        ],
      },
      ...toolRound,
      ...toolRound,
    ];
    expect(placeOf(messages)).toEqual({
      first: CHIP,
      latest: "Our shift lead.",
      turn: 1,
      reply: 2,
    });
  });
});

describe("the recorded driver", () => {
  const driver = recordedDriver(FIXTURES);

  // Direction/20, fix A: a turn plays only when the visitor said its words.
  test("a line the recording doesn't hold at that turn gets the no-match line, never that turn's words", async () => {
    const second = SAMPLE.turns[1];
    if (second === undefined) throw new Error("The sample has one turn.");
    const reply = await driver.call(
      {
        model: "recorded",
        system: [],
        tools: [],
        messages: [
          { role: "user", content: CHIP },
          { role: "assistant", content: "A sketch." },
          { role: "user", content: `Not ${second.visitor}` },
        ],
        maxTokens: 100,
      },
      () => undefined,
    );
    expect(reply.content).toEqual(NO_MATCH_SPOKEN);
  });

  test("picks a recording by its first line, with whitespace and case set aside", async () => {
    const pieces: string[] = [];
    const reply = await driver.call(
      call([
        {
          role: "user",
          content: `  ${CHIP.toUpperCase().replace(/ /g, "   ")}\n`,
        },
      ]),
      (piece) => pieces.push(piece),
    );
    expect(reply.content).toEqual(SAMPLE.turns[0]?.replies[0]?.content);
    expect(reply.stopReason).toBe("tool_use");
    expect(pieces).toEqual(["Here is a first sketch of your refunds."]);
  });

  test("gives the next reply after a tool round", async () => {
    const reply = await driver.call(
      call([{ role: "user", content: CHIP }, ...toolRound]),
      () => undefined,
    );
    expect(reply.content).toEqual(SAMPLE.turns[0]?.replies[1]?.content);
    // The turn ends by speaking through the reply tool (direction/25).
    expect(reply.stopReason).toBe("tool_use");
  });

  test("gives the second turn's first reply on the second visitor message", async () => {
    const reply = await driver.call(
      call([
        { role: "user", content: CHIP },
        { role: "assistant", content: "Who reads it?" },
        { role: "user", content: "Our shift lead reads each one." },
      ]),
      () => undefined,
    );
    expect(reply.content).toEqual(SAMPLE.turns[1]?.replies[0]?.content);
  });

  test("costs nothing", async () => {
    const reply = await driver.call(
      call([{ role: "user", content: CHIP }]),
      () => undefined,
    );
    expect(reply.usage).toEqual({
      input_tokens: 0,
      output_tokens: 0,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
    });
  });

  test("a talk that matches no recording gets the no-match line", async () => {
    const pieces: string[] = [];
    const reply = await driver.call(
      call([{ role: "user", content: "We fax letters." }]),
      (piece) => pieces.push(piece),
    );
    // Through the reply tool, as every line to the visitor (direction/25).
    expect(reply.content).toEqual(NO_MATCH_SPOKEN);
    expect(reply.stopReason).toBe("tool_use");
    expect(pieces).toEqual([]);
    expect(NO_MATCH).toBe(
      "This preview plays three recorded talks. Press Start over to pick another.",
    );
  });

  test("a talk past its recording's end gets the no-match line", async () => {
    const messages: ModelMessage[] = [];
    for (let turn = 0; turn < 4; turn += 1) {
      messages.push(
        { role: "user", content: turn === 0 ? CHIP : "More." },
        { role: "assistant", content: "Yes." },
      );
    }
    messages.pop();
    const reply = await driver.call(call(messages), () => undefined);
    expect(reply.content).toEqual(NO_MATCH_SPOKEN);
  });

  test("offers the recording's next visitor line, and none after the last", () => {
    expect(driver.next?.(call([{ role: "user", content: CHIP }]))).toBe(
      SAMPLE.turns[1]?.visitor,
    );
    const last: ModelMessage[] = [
      { role: "user", content: CHIP },
      { role: "assistant", content: "a" },
      { role: "user", content: "b" },
      { role: "assistant", content: "c" },
      { role: "user", content: "d" },
    ];
    expect(driver.next?.(call(last))).toBeNull();
    expect(
      driver.next?.(call([{ role: "user", content: "We fax letters." }])),
    ).toBeNull();
  });
});

describe("a recorded talk, end to end", () => {
  test("draws for real on the server, and offers the next line", async () => {
    const { deps, server } = makeDeps({ driver: recordedDriver(FIXTURES) });
    const { lines } = await runChat({ talk: talk(CHIP), script: null }, deps);
    const script = (
      SAMPLE.turns[0]?.replies[0]?.content[1] as { input: { script: unknown } }
    ).input.script;
    // Words before a tool call are never shown. The turn's one reply is,
    // as code builds it (direction/25).
    expect(lines).toEqual([
      { type: "start", mode: "recorded" },
      { type: "tool", phase: "start", call: "c1", tool: "check_scene" },
      {
        type: "tool",
        phase: "end",
        call: "c1",
        tool: "check_scene",
        ok: true,
        note: "The script is good.",
      },
      { type: "script", script, link: scene.playerLink(script) },
      {
        type: "text",
        text: "Here is a first sketch of your refunds.\n\nWho reads a reply before it goes out?",
      },
      { type: "suggest", replies: ["Our shift lead reads each one."] },
      { type: "done" },
    ]);
    expect(server.calls("check_scene")).toHaveLength(1);
  });

  test("its second turn changes the drawing with change_scene", async () => {
    const { deps } = makeDeps({ driver: recordedDriver(FIXTURES) });
    const first = await runChat({ talk: talk(CHIP), script: null }, deps);
    const drawn = first.lines.find((line) => line.type === "script")?.script;
    const { lines } = await runChat(
      {
        talk: talk(
          CHIP,
          "Who reads a reply before it goes out?",
          "Our shift lead reads each one.",
        ),
        script: drawn,
      },
      deps,
    );
    const changed = lines.find((line) => line.type === "script")?.script as {
      beats: { caption: string }[];
    };
    expect(changed.beats[5]?.caption).toBe(
      "The shift lead reads it and signs.",
    );
    expect(lines).toContainEqual({
      type: "suggest",
      replies: ["About ten minutes, twenty times a day."],
    });
  });

  test("a talk that matches none gets the no-match line, then done, and no suggest", async () => {
    const { deps } = makeDeps({ driver: recordedDriver(FIXTURES) });
    const { lines } = await runChat(
      { talk: talk("We fax letters."), script: null },
      deps,
    );
    expect(lines).toEqual([
      { type: "start", mode: "recorded" },
      { type: "text", text: NO_MATCH },
      { type: "done" },
    ]);
  });
});

describe("a recording's file", () => {
  test("must be text and tool_use replies, with its chip as its first line", () => {
    const good = structuredClone(SAMPLE);
    expect(parseRecording(good)).toEqual(SAMPLE);
    expect(() => parseRecording({ ...good, chip: "Something else." })).toThrow(
      /chip/,
    );
    expect(() => parseRecording({ ...good, turns: [] })).toThrow(/turns/);
    expect(() =>
      parseRecording({
        ...good,
        turns: [
          {
            visitor: good.chip,
            replies: [
              { content: [{ type: "tool_result" }], stop_reason: "end_turn" },
            ],
          },
        ],
      }),
    ).toThrow(/text and tool_use/);
    expect(() => parseRecording("not a recording")).toThrow();
  });
});

// Direction/20, fix B: "Now the doctor's mark starts it", not "Changed:
// Doctor's note". Each recorded change carries its caption, in the
// visitor's own words, as the model is told to send one.
describe("a recording's changes", () => {
  const plain = (text: string) =>
    new Set(text.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const SMALL = new Set([
    "a",
    "an",
    "the",
    "it",
    "and",
    "of",
    "to",
    "in",
    "at",
    "our",
    "now",
    "added",
  ]);
  test.each(RECORDINGS.map((one) => [one.id, one] as const))(
    "%s: each change has its caption, short, plain, and in the visitor's words",
    (_, recording) => {
      let seen = 0;
      for (const turn of recording.turns) {
        for (const reply of turn.replies) {
          for (const block of reply.content) {
            if (block.type !== "tool_use" || block.name !== "change_scene") {
              continue;
            }
            seen += 1;
            const caption = (block.input as { caption?: unknown }).caption;
            expect(typeof caption, turn.visitor).toBe("string");
            const words = String(caption);
            expect(words.length).toBeGreaterThan(0);
            expect(words.length).toBeLessThanOrEqual(80);
            expect(words).toMatch(/^[A-Z]/);
            expect(words).not.toMatch(/[—;]/);
            // It shares a word that matters with what the visitor said.
            const theirs = plain(turn.visitor);
            const shared = [...plain(words)].filter(
              (one) => theirs.has(one) && !SMALL.has(one),
            );
            expect(shared.length, `${words} | ${turn.visitor}`).toBeGreaterThan(
              0,
            );
          }
        }
      }
      expect(seen).toBeGreaterThan(0);
    },
  );
});

// Direction/21: the chat sets the thing the work is about with the first
// sketch, in the visitor's own word.
describe("a recording's first sketch", () => {
  test.each([
    ["clinic-referrals", "referral"],
    ["store-orders", "order"],
    ["office-invoices", "invoice"],
  ])("%s names what the work is about: %s", (id, thing) => {
    const recording = RECORDINGS.find((one) => one.id === id);
    const sketch = recording?.turns[0]?.replies
      .flatMap((reply) => reply.content)
      .find(
        (block) => block.type === "tool_use" && block.name === "check_scene",
      );
    expect(
      (sketch as { input?: { script?: { thing?: string } } } | undefined)?.input
        ?.script?.thing,
    ).toBe(thing);
    expect(recording?.turns[0]?.visitor.toLowerCase()).toContain(thing);
  });
});

describe("the driver for a config", () => {
  test("is recorded when the config says so", () => {
    expect(driverFor({ mode: "recorded" }, { recordings: FIXTURES }).mode).toBe(
      "recorded",
    );
    expect(CONFIG.mode).toBe("recorded");
  });

  // Slice 2 brings live mode. With no key it is refused, and says what is
  // missing. This took the place of "says plainly that live comes in slice
  // 2".
  test("live with no key says plainly what is missing", () => {
    expect(() => driverFor({ mode: "live" }, { recordings: FIXTURES })).toThrow(
      /ANTHROPIC_API_KEY/,
    );
  });
});

describe("the recordings the Worker plays", () => {
  const folder = here("../../recorded");
  const files = existsSync(folder)
    ? readdirSync(folder).filter((name) => name.endsWith(".json"))
    : [];

  test("are every file in chat/recorded/, each imported in recordings.ts", () => {
    expect(RECORDINGS.map((one) => `${one.id}.json`).sort()).toEqual(
      [...files].sort(),
    );
    if (files.length > 0) expect(RECORDINGS).toEqual(readRecordings(folder));
  });

  // The three real recordings, one for each chip under the box.
  test("start with the chips' words exactly, one for each chip", () => {
    for (const chip of CHIPS) {
      const recording = RECORDINGS.find((one) => one.id === chip.id);
      expect(recording?.chip, chip.id).toBe(chip.text);
      expect(recording?.turns[0]?.visitor).toBe(chip.text);
      expect(recording?.trade).toBe(chip.trade);
    }
    expect(RECORDINGS).toHaveLength(CHIPS.length);
  });
});
