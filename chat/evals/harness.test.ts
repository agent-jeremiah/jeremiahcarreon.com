import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  fakeMessages,
  usageOf,
  type FakeReply,
} from "../test-fixtures/fake-messages.ts";
import { costOf } from "../src/cost.ts";
import { liveDriver } from "../src/drivers/live.ts";
import { recordedDriver } from "../src/drivers/recorded.ts";
import { RECORDINGS } from "../src/recordings.ts";
import { CHORES, PICTURE_RIGHT } from "./chores.ts";
import * as scene from "../../mcp/src/generated/scene.js";
import { runEvals, writeLinks, writeResults } from "./harness.ts";

// Slice 2: the eval harness. It runs each chore's talk through the real
// chat Worker and MCP server, in this process, with the driver it is
// given. It adds up the cost of every reply from the token counts the API
// returns, and stops the run once the total passes its ceiling
// (direction/24). Serious.

const KEY = ["sk", "ant", "test", "fedcba9876543210"].join("-");
const MODEL = "claude-haiku-5-5";
/** The local site's address, built at runtime: no address in a test. */
const LOOPBACK = [127, 0, 0, 1].join(".");
const RECORDED = CHORES.filter((one) =>
  RECORDINGS.some((recording) => recording.id === one.id),
);

/** A reply of words only, with the usage given. */
/** A reply that speaks through the reply tool, as the model must (direction/25). */
const says = (words: string, usage = usageOf({})): FakeReply => ({
  content: [
    {
      type: "tool_use",
      id: "toolu_fake",
      name: "reply",
      input: { say: words },
    },
  ],
  stopReason: "tool_use",
  usage,
});

describe("the eval harness", () => {
  test("on recorded replies, the three recorded talks pass every check, and cost nothing", async () => {
    const run = await runEvals({
      model: MODEL,
      driver: recordedDriver(RECORDINGS),
      ceiling: 1,
      chores: RECORDED,
    });
    expect(run.chores.map((one) => one.id)).toEqual(
      RECORDED.map((one) => one.id),
    );
    for (const chore of run.chores) {
      expect(
        chore.checks.filter((one) => !one.ok),
        chore.id,
      ).toEqual([]);
      expect(chore.passed, chore.id).toBe(true);
    }
    expect(run.dollars).toBe(0);
    expect(run.stopped).toBeUndefined();
  });

  test("adds up each chore's tokens and cost from the replies' own usage", async () => {
    const usage = usageOf({
      input_tokens: 4000,
      output_tokens: 500,
      cache_read_input_tokens: 25_000,
      cache_creation_input_tokens: 0,
    });
    const api = fakeMessages(() => says("Tell me more.", usage));
    const chores = CHORES.slice(3, 5);
    const run = await runEvals({
      model: MODEL,
      driver: liveDriver({ apiKey: KEY, fetch: api.fetch }),
      ceiling: 1,
      chores,
    });
    const each = costOf(MODEL, usage);
    for (const [at, chore] of run.chores.entries()) {
      const calls = chore.calls;
      // Words only, so one call a turn: the four answers, and the picture
      // is right twice.
      expect(calls, chore.id).toBe(chore.talk.length);
      expect(chore.talk[0]?.visitor).toBe(chores[at]?.first);
      expect(chore.tokens).toEqual({
        input_tokens: 4000 * calls,
        output_tokens: 500 * calls,
        cache_read_input_tokens: 25_000 * calls,
        cache_creation_input_tokens: 0,
      });
      expect(chore.dollars).toBeCloseTo(each * calls, 10);
    }
    expect(run.calls).toBe(api.seen.length);
    expect(run.dollars).toBeCloseTo(each * api.seen.length, 10);
    // Words only, so the checks find no drawing: the chores fail, and say why.
    expect(run.chores.every((one) => !one.passed)).toBe(true);
  });

  test("stops itself once the cost passes the ceiling, makes no more calls, and says where", async () => {
    // Each reply costs 0.01 dollars: 100,000 output tokens at 0.10 a million
    // is too little, so the reply is 20,000 output tokens at 0.50 a million.
    const usage = usageOf({ output_tokens: 20_000 });
    expect(costOf(MODEL, usage)).toBeCloseTo(0.01, 10);
    const api = fakeMessages(() => says("Tell me more.", usage));
    const run = await runEvals({
      model: MODEL,
      driver: liveDriver({ apiKey: KEY, fetch: api.fetch }),
      ceiling: 0.025,
      chores: CHORES.slice(3),
    });
    // The third reply passes 0.025, and nothing is called after it.
    expect(api.seen).toHaveLength(3);
    expect(run.calls).toBe(3);
    expect(run.dollars).toBeCloseTo(0.03, 10);
    expect(run.stopped).toEqual({
      chore: CHORES[3]?.id,
      dollars: run.dollars,
      ceiling: 0.025,
    });
    // Chores it never reached are not in the results.
    expect(run.chores.map((one) => one.id)).toEqual([CHORES[3]?.id]);
  });

  test("a ceiling already passed calls nothing", async () => {
    const api = fakeMessages(() => says("Tell me more."));
    const run = await runEvals({
      model: MODEL,
      driver: liveDriver({ apiKey: KEY, fetch: api.fetch }),
      ceiling: 0,
      chores: CHORES.slice(3, 4),
    });
    expect(api.seen).toHaveLength(0);
    expect(run.stopped?.dollars).toBe(0);
  });

  test("writes the results to a file, with the model, the ceiling, each chore, and never the key", async () => {
    const api = fakeMessages(() =>
      says("Tell me more.", usageOf({ output_tokens: 10 })),
    );
    const run = await runEvals({
      model: MODEL,
      driver: liveDriver({ apiKey: KEY, fetch: api.fetch }),
      ceiling: 1,
      chores: CHORES.slice(3, 4),
    });
    const folder = mkdtempSync(join(tmpdir(), "evals-"));
    const path = join(folder, "results.json");
    writeResults(path, run);
    const written = readFileSync(path, "utf8");
    // One call for each of the chore's lines: words only, so no tool rounds.
    const calls = run.chores[0]?.talk.length;
    expect(calls).toBe(run.calls);
    expect(JSON.parse(written)).toMatchObject({
      model: MODEL,
      ceiling: 1,
      calls,
      chores: [{ id: CHORES[3]?.id, calls }],
    });
    expect(written).not.toContain(KEY);
  });

  // After the first live run: a failure must be read, not guessed at. Each
  // chore keeps its talk's words, turn by turn, and its last script.
  test("keeps each talk's words, turn by turn, and its last script", async () => {
    const run = await runEvals({
      model: MODEL,
      driver: recordedDriver(RECORDINGS),
      ceiling: 1,
      chores: RECORDED.slice(0, 1),
    });
    const [clinic] = run.chores;
    const chore = RECORDED[0];
    expect(clinic?.talk.map((one) => one.visitor)).toEqual([
      ...(chore?.lines ?? []),
      "Use the recommended answer for the rest.",
    ]);
    expect(clinic?.talk[0]?.drew).toBe(true);
    expect(clinic?.talk[0]?.said).toMatch(/first sketch/i);
    expect(clinic?.script).toMatchObject({ thing: "referral" });
    // Each turn says which tools it called.
    expect(clinic?.talk[0]?.tools).toEqual(["check_scene"]);
    expect(clinic?.talk[1]?.tools).toEqual(["change_scene"]);
  });

  // Direction/26: on a live model, mark each turn where the visitor's line
  // did not answer the question the chat asked.
  test("marks each turn where the visitor's line did not answer the question asked", async () => {
    // Each question goes in ask, as the reply shape wants. A question in
    // say would be sent back, and use up the next reply.
    const asks = [
      ["Here is a first sketch.", "What starts it?"],
      ["Done.", "Does anyone ever call the specialist first?"],
      ["Thanks.", "How long does one take by hand?"],
    ];
    let at = 0;
    const api = fakeMessages(() => {
      const [say, ask] = asks[at++] ?? ["Thanks."];
      return {
        content: [
          {
            type: "tool_use",
            id: "toolu_fake",
            name: "reply",
            input: ask === undefined ? { say } : { say, ask },
          },
        ],
        stopReason: "tool_use",
        usage: usageOf({}),
      };
    });
    const run = await runEvals({
      model: MODEL,
      driver: liveDriver({ apiKey: KEY, fetch: api.fetch }),
      ceiling: 1,
      chores: CHORES.slice(3, 4),
    });
    const talk = run.chores[0]?.talk ?? [];
    // The first line answers nothing: it starts the talk.
    expect(talk[0]?.offQuestion).toBeUndefined();
    // "What starts it?" is answered with what starts it.
    expect(talk[1]?.offQuestion).toBe(false);
    // A question on no topic gets an answer to something else.
    expect(talk[2]?.offQuestion).toBe(true);
    expect(talk[3]?.offQuestion).toBe(false);
  });

  // Run 4 on Haiku 5.5: the visitor said the picture was right, the model
  // said it was ready, and code asked "Is that close?". The harness stopped
  // there, one turn before part two. It now answers that too, and stops
  // only after saying the picture is right twice in a row.
  test("answers code's own 'Is that close?' before it stops", async () => {
    const api = fakeMessages(() => ({
      content: [
        {
          type: "tool_use",
          id: "toolu_fake",
          name: "reply",
          input: { say: "The picture shows the normal run.", ready: true },
        },
      ],
      stopReason: "tool_use",
      usage: usageOf({}),
    }));
    const chore = CHORES[3];
    const run = await runEvals({
      model: MODEL,
      driver: liveDriver({ apiKey: KEY, fetch: api.fetch }),
      ceiling: 1,
      chores: chore === undefined ? [] : [chore],
    });
    // Slice 3a: the first ready gets code's rules question, which this
    // chore, with no rules, answers "All the same".
    expect(run.chores[0]?.talk.map((one) => one.visitor)).toEqual([
      chore?.first,
      "All the same",
      PICTURE_RIGHT,
      PICTURE_RIGHT,
    ]);
  });

  // Direction/27: the prompt experiments run on the same code, so the form
  // is a setting of the run, and the results say which it was.
  test("runs with the prompt form it is given, and the results say which", async () => {
    const api = fakeMessages(() => says("Tell me more."));
    const form = { kits: "shared", schema: "short" } as const;
    const run = await runEvals({
      model: MODEL,
      driver: liveDriver({ apiKey: KEY, fetch: api.fetch }),
      ceiling: 1,
      chores: CHORES.slice(3, 4),
      prompt: form,
    });
    expect(run.prompt).toEqual(form);
    const body = JSON.stringify(api.seen[0]?.body);
    expect(body).toContain("get_kit");
    expect(body).toContain("The script format in plain words");
    const plain = await runEvals({
      model: MODEL,
      driver: liveDriver({ apiKey: KEY, fetch: api.fetch }),
      ceiling: 1,
      chores: CHORES.slice(3, 4),
    });
    // The Worker's own: the short prompt since direction/29.
    expect(plain.prompt).toEqual({ kits: "shared", schema: "short" });
  });

  // Direction/28, small thing 6: one turn took three tries at change_scene,
  // and nobody could see how long the visitor waited. Each turn keeps the
  // seconds from send to the last line.
  test("keeps the seconds each turn took, from send to the last line", async () => {
    let now = 0;
    const api = fakeMessages(() => {
      now += 1_250;
      return says("Tell me more.");
    });
    const run = await runEvals({
      model: MODEL,
      driver: liveDriver({ apiKey: KEY, fetch: api.fetch }),
      ceiling: 1,
      chores: CHORES.slice(3, 4),
      clock: () => now,
    });
    const talk = run.chores[0]?.talk ?? [];
    expect(talk.length).toBeGreaterThan(1);
    // One call a turn, each 1.25 seconds by this clock.
    for (const turn of talk) expect(turn.seconds).toBe(1.3);
  });

  // Direction/25: so the PM can open what each talk drew.
  test("writes a file of links, one line per chore, that open its last script on /create", async () => {
    const run = await runEvals({
      model: MODEL,
      driver: recordedDriver(RECORDINGS),
      ceiling: 1,
      chores: RECORDED,
    });
    const folder = mkdtempSync(join(tmpdir(), "evals-"));
    const path = join(folder, "links.txt");
    writeLinks(path, run);
    const lines = readFileSync(path, "utf8").trimEnd().split("\n");
    expect(lines).toHaveLength(RECORDED.length);
    for (const [at, chore] of run.chores.entries()) {
      const line = lines[at] ?? "";
      expect(
        line.startsWith(`${chore.id}: http://${LOOPBACK}:4400/create#scene=`),
      ).toBe(true);
      const carried = line.split("#scene=")[1] ?? "";
      expect(scene.decodeScript(carried)).toEqual(chore.script);
    }
  });
});
