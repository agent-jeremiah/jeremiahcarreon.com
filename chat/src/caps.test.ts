import { describe, expect, test } from "vitest";
import {
  calls,
  example,
  fakeDriver,
  makeDeps,
  NOW,
  post,
  runChat,
  says,
  talk,
  use,
} from "../test-fixtures/helpers.ts";
import { CONFIG, PRICES } from "./config.ts";
import { callerMark, dayOf, hourOf, type Counter } from "./counter.ts";
import { handleChat, stopText } from "./handle.ts";

// Addresses from the ranges set aside for documentation, put together
// here, so none sits in the repo as text.
const ONE_ADDRESS = [192, 0, 2, 1].join(".");
const OTHER_ADDRESS = [198, 51, 100, 4].join(".");

// Every cap in config.ts, each just under and just over its limit. A stop
// is the start line, then the stop, with no done after it. The model is
// never called for a turn a cap stops first.

const FIRST = "We answer refund requests by hand.";
const DAY = dayOf(NOW);

const sonnet = (input: number, output: number) => ({
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
});

const stopped = (reason: string) => [
  { type: "start", mode: "recorded" },
  { type: "stop", reason, text: stopText(reason as never, CONFIG) },
];

describe("the config", () => {
  test("holds the contract's caps", () => {
    expect(CONFIG).toMatchObject({
      mode: "recorded",
      model: "claude-sonnet-5-5",
      messageChars: 2000,
      talkTurns: 60,
      replyTokens: 1500,
      toolCallsPerTurn: 6,
      requestsPerHour: 60,
      dayDollars: 2,
      bodyBytes: 65536,
      tools: [
        "check_scene",
        "change_scene",
        "next_question",
        "answer_question",
        "answer_rest",
      ],
      filled: {
        change_scene: ["script"],
        next_question: ["script", "answers"],
        answer_question: ["script", "answers"],
        answer_rest: ["script", "answers"],
      },
      planAnswers: 200,
      noteChars: 200,
    });
  });

  test("says when and where its prices were read", () => {
    expect(PRICES.readOn).toBe("2026-12-06");
    expect(PRICES.source).toBe(
      "https://platform.claude.com/docs/en/about-claude/pricing",
    );
  });
});

describe("characters in a message", () => {
  test("2000 go through", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps } = makeDeps({ driver });
    const { lines } = await runChat(
      { talk: talk("a".repeat(2000)), script: null },
      deps,
    );
    expect(lines.at(-1)).toEqual({ type: "done" });
  });

  test("2001 stop with too-long, and the model never sees them", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps, events } = makeDeps({ driver });
    const { lines } = await runChat(
      { talk: talk("a".repeat(2001)), script: null },
      deps,
    );
    expect(lines).toEqual(stopped("too-long"));
    expect(driver.sent).toHaveLength(0);
    expect(events).toEqual([
      { kind: "cap-reached", source: "chat", outcome: "refused" },
    ]);
  });

  test("are counted as characters, not bytes", async () => {
    const { deps } = makeDeps({ driver: fakeDriver([says("Hello.")]) });
    const { lines } = await runChat(
      { talk: talk("é".repeat(2000)), script: null },
      deps,
    );
    expect(lines.at(-1)).toEqual({ type: "done" });
  });
});

describe("turns in a talk", () => {
  const long = (visitors: number) =>
    talk(
      ...Array.from(
        { length: visitors * 2 - 1 },
        (_, index) => `Line ${String(index)}.`,
      ),
    );

  test("60 visitor messages go through", async () => {
    const { deps } = makeDeps({ driver: fakeDriver([says("Hello.")]) });
    const { lines } = await runChat({ talk: long(60), script: null }, deps);
    expect(lines.at(-1)).toEqual({ type: "done" });
  });

  test("61 stop with turns, and the talk is finished", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps, events } = makeDeps({ driver });
    const { lines } = await runChat({ talk: long(61), script: null }, deps);
    expect(lines).toEqual(stopped("turns"));
    expect(driver.sent).toHaveLength(0);
    expect(events).toEqual([
      { kind: "cap-reached", source: "chat", outcome: "refused" },
      { kind: "talk-finished", source: "chat", outcome: "refused" },
    ]);
  });
});

describe("turns from one caller in an hour", () => {
  test("60 go through, and the 61st stops with rate", async () => {
    const driver = fakeDriver(() => says("Hello."));
    const { deps, events } = makeDeps({ driver });
    for (let turn = 0; turn < 60; turn += 1) {
      const { lines } = await runChat(
        { talk: talk(FIRST), script: null },
        deps,
      );
      expect(lines.at(-1)).toEqual({ type: "done" });
    }
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(lines).toEqual(stopped("rate"));
    expect(driver.sent).toHaveLength(60);
    expect(events.at(-1)).toEqual({
      kind: "cap-reached",
      source: "chat",
      outcome: "refused",
    });
  });

  test("another caller is counted apart", async () => {
    const { deps, counter } = makeDeps({
      driver: fakeDriver(() => says("Hello.")),
    });
    const hour = hourOf(NOW);
    const mark = await callerMark(await counter.salt(hour), deps.address ?? "");
    for (let hit = 0; hit < 60; hit += 1) await counter.hit(mark, hour);
    const { lines } = await runChat(
      { talk: talk(FIRST), script: null },
      { ...deps, address: ONE_ADDRESS },
    );
    expect(lines.at(-1)).toEqual({ type: "done" });
    const { lines: again } = await runChat(
      { talk: talk(FIRST), script: null },
      deps,
    );
    expect(again).toEqual(stopped("rate"));
  });

  test("the next hour starts again", async () => {
    let now = NOW;
    const { deps } = makeDeps({
      driver: fakeDriver(() => says("Hello.")),
      clock: () => now,
    });
    for (let turn = 0; turn < 61; turn += 1) {
      await runChat({ talk: talk(FIRST), script: null }, deps);
    }
    now += 60 * 60 * 1000;
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(lines.at(-1)).toEqual({ type: "done" });
  });

  test("on Cloudflare the caller is cf-connecting-ip", async () => {
    const { deps, counter } = makeDeps({
      driver: fakeDriver(() => says("Hello.")),
    });
    const rest = { ...deps, address: undefined };
    const request = () => {
      const one = post({ talk: talk(FIRST), script: null });
      one.headers.set("cf-connecting-ip", OTHER_ADDRESS);
      return one;
    };
    await (await handleChat(request(), rest)).text();
    const hour = hourOf(NOW);
    const mark = await callerMark(await counter.salt(hour), OTHER_ADDRESS);
    expect(await counter.hit(mark, hour)).toBe(2);
  });
});

describe("the day's dollars", () => {
  test("$1.99 spent goes through", async () => {
    const { deps, counter } = makeDeps({
      driver: fakeDriver([says("Hello.")]),
    });
    await counter.spend(DAY, 1.99);
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(lines.at(-1)).toEqual({ type: "done" });
  });

  test("$2 spent stops with day, and the talk is finished", async () => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps, counter, events } = makeDeps({ driver });
    await counter.spend(DAY, 2);
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(lines).toEqual(stopped("day"));
    expect(driver.sent).toHaveLength(0);
    expect(events).toEqual([
      { kind: "cap-reached", source: "chat", outcome: "refused" },
      { kind: "talk-finished", source: "chat", outcome: "refused" },
    ]);
  });

  test("yesterday's spending does not count today", async () => {
    const { deps, counter } = makeDeps({
      driver: fakeDriver([says("Hello.")]),
    });
    await counter.spend(dayOf(NOW - 24 * 60 * 60 * 1000), 5);
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(lines.at(-1)).toEqual({ type: "done" });
  });

  test("each reply adds its usage times the price", async () => {
    // Sonnet 5.5: 100,000 in at $2 a million, 10,000 out at $10 a million.
    const { deps, counter } = makeDeps({
      driver: fakeDriver([says("Hello.", sonnet(100_000, 10_000))]),
    });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(await counter.spent(DAY)).toBeCloseTo(0.3, 10);
  });

  test("a turn that passes the cap between replies stops with day, before the next", async () => {
    const driver = fakeDriver([
      calls(
        [use("check_scene", { script: example() })],
        sonnet(100_000, 10_000),
      ),
      says("Never sent."),
    ]);
    const { deps, counter, server } = makeDeps({ driver });
    await counter.spend(DAY, 1.8);
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(lines).toEqual(stopped("day"));
    expect(driver.sent).toHaveLength(1);
    expect(server.calls("check_scene")).toHaveLength(0);
  });

  test("a turn that stays under the cap between replies goes on", async () => {
    const driver = fakeDriver([
      calls(
        [use("check_scene", { script: example() })],
        sonnet(100_000, 10_000),
      ),
      says("Who signs?"),
    ]);
    const { deps, counter } = makeDeps({ driver });
    await counter.spend(DAY, 1.6);
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(lines.at(-1)).toEqual({ type: "done" });
    expect(await counter.spent(DAY)).toBeCloseTo(1.9, 10);
  });

  test("Haiku's second tier counts the whole prompt, cache reads included", async () => {
    const usage = {
      input_tokens: 1_000,
      output_tokens: 1_000,
      cache_read_input_tokens: 100_000,
      cache_creation_input_tokens: 0,
    };
    const { deps, counter } = makeDeps({
      config: { ...CONFIG, model: "claude-haiku-5-5" },
      driver: fakeDriver([says("Hello.", usage)]),
    });
    await runChat({ talk: talk(FIRST), script: null }, deps);
    // 1,000 x 0.50 + 100,000 x 0.05 + 1,000 x 2.50, per million.
    expect(await counter.spent(DAY)).toBeCloseTo(0.008, 10);
  });
});

describe("a counter that fails", () => {
  const failing = (broken: keyof Counter): Counter => {
    const fine: Counter = {
      salt: () => Promise.resolve("salt"),
      hit: () => Promise.resolve(1),
      spend: (_, dollars) => Promise.resolve(dollars),
      spent: () => Promise.resolve(0),
    };
    return {
      ...fine,
      [broken]: () => Promise.reject(new Error("Storage is down.")),
    };
  };

  test.each(["salt", "hit", "spent"] as const)(
    "at %s stops the turn with busy, and never runs uncapped",
    async (broken) => {
      const driver = fakeDriver([says("Hello.")]);
      const { deps } = makeDeps({ driver, counter: failing(broken) });
      const { lines } = await runChat(
        { talk: talk(FIRST), script: null },
        deps,
      );
      expect(lines).toEqual(stopped("busy"));
      expect(driver.sent).toHaveLength(0);
    },
  );

  test("at spend, after a reply that cost something, stops the turn with busy", async () => {
    const driver = fakeDriver([
      calls([use("check_scene", { script: example() })], sonnet(1_000, 100)),
      says("Never sent."),
    ]);
    const { deps } = makeDeps({ driver, counter: failing("spend") });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(lines).toEqual(stopped("busy"));
    expect(driver.sent).toHaveLength(1);
  });

  test("that gives a count that is not a number stops with busy", async () => {
    const counter: Counter = {
      salt: () => Promise.resolve("salt"),
      hit: () => Promise.resolve(Number.NaN),
      spend: (_, dollars) => Promise.resolve(dollars),
      spent: () => Promise.resolve(0),
    };
    const { deps } = makeDeps({ counter });
    const { lines } = await runChat({ talk: talk(FIRST), script: null }, deps);
    expect(lines).toEqual(stopped("busy"));
  });
});

describe("the request", () => {
  const big = (bytes: number) => {
    const body = JSON.stringify({ talk: talk(FIRST), script: { pad: "" } });
    const pad = "x".repeat(bytes - body.length);
    return JSON.stringify({ talk: talk(FIRST), script: { pad } });
  };

  test("64 KB goes through", async () => {
    const body = big(65536);
    expect(new TextEncoder().encode(body).length).toBe(65536);
    const { deps } = makeDeps({ driver: fakeDriver([says("Hello.")]) });
    const { response } = await runChat(body, deps);
    expect(response.status).toBe(200);
  });

  test("one byte more gets 413, and nothing it sent is said back", async () => {
    const { deps } = makeDeps();
    const response = await handleChat(post(big(65537)), deps);
    expect(response.status).toBe(413);
    const answer = (await response.json()) as Record<string, unknown>;
    expect(Object.keys(answer)).toEqual(["error"]);
    expect(JSON.stringify(answer)).not.toContain("xxx");
  });

  test.each([
    ["text that is not JSON", "We fax letters"],
    ["a list", "[]"],
    ["no talk", JSON.stringify({ script: null })],
    ["an empty talk", JSON.stringify({ talk: [], script: null })],
    [
      "a talk that ends with the chat",
      JSON.stringify({ talk: talk(FIRST, "Who?"), script: null }),
    ],
    [
      "a role that is not visitor or chat",
      JSON.stringify({ talk: [{ role: "system", text: FIRST }], script: null }),
    ],
    [
      "an entry with more than role and text",
      JSON.stringify({
        talk: [{ role: "visitor", text: FIRST, html: "<b>" }],
        script: null,
      }),
    ],
    [
      "text that is not text",
      JSON.stringify({ talk: [{ role: "visitor", text: 7 }], script: null }),
    ],
    ["an empty message", JSON.stringify({ talk: talk("   "), script: null })],
    [
      "a script that is not an object",
      JSON.stringify({ talk: talk(FIRST), script: "a script" }),
    ],
    [
      "more than talk and script",
      JSON.stringify({
        talk: talk(FIRST),
        script: null,
        model: "claude-opus-5-5",
      }),
    ],
  ])("%s gets 400, and nothing it sent is said back", async (_, body) => {
    const driver = fakeDriver([says("Hello.")]);
    const { deps } = makeDeps({ driver });
    const response = await handleChat(post(body), deps);
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const answer = (await response.json()) as { error: string };
    expect(Object.keys(answer)).toEqual(["error"]);
    expect(answer.error).not.toContain("fax");
    expect(answer.error).not.toContain(FIRST);
    expect(driver.sent).toHaveLength(0);
  });

  test("GET says the mode, and is never cached", async () => {
    const { deps } = makeDeps();
    const response = await handleChat(
      new Request("https://jeremiahcarreon.com/api/chat"),
      deps,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ mode: "recorded" });
    const live = await handleChat(
      new Request("https://jeremiahcarreon.com/api/chat"),
      {
        ...deps,
        config: { ...CONFIG, mode: "live" },
      },
    );
    expect(await live.json()).toEqual({ mode: "live" });
  });

  test("other methods get 405", async () => {
    const { deps } = makeDeps();
    const response = await handleChat(
      new Request("https://jeremiahcarreon.com/api/chat", {
        method: "PUT",
        body: "{}",
      }),
      deps,
    );
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET, POST");
  });
});
