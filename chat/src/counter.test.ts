import { createHash } from "node:crypto";
import type { DurableObjectStorage } from "cloudflare:workers";
import { describe, expect, test } from "vitest";
import {
  ADDRESS,
  fakeDriver,
  makeDeps,
  NOW,
  runChat,
  says,
  talk,
} from "../test-fixtures/helpers.ts";
import { callerMark, dayOf, hourOf, MemoryCounter } from "./counter.ts";
import { ChatCounter, durableCounter } from "./durable.ts";

// The chat's counts. A caller is kept only as a mark made with the hour's
// salt, never as an address. On Cloudflare the counts live in a Durable
// Object, tested here with a fake of its storage.

const HOUR = 60 * 60 * 1000;

/** A Durable Object's storage, in a map, with its alarm. */
function fakeStorage() {
  const data = new Map<string, unknown>();
  let alarm: number | null = null;
  const storage: DurableObjectStorage = {
    get: <T>(key: string) => Promise.resolve(data.get(key) as T | undefined),
    put: (key, value) => {
      data.set(key, structuredClone(value));
      return Promise.resolve();
    },
    delete: (keys) =>
      Promise.resolve(keys.filter((key) => data.delete(key)).length),
    list: <T>({ prefix }: { prefix: string }) =>
      Promise.resolve(
        new Map(
          [...data].filter(([key]) => key.startsWith(prefix)) as [string, T][],
        ),
      ),
    getAlarm: () => Promise.resolve(alarm),
    setAlarm: (time) => {
      alarm = time;
      return Promise.resolve();
    },
  };
  return { storage, data, alarm: () => alarm };
}

/** ChatCounter with a fake storage and a clock the test moves. */
function chatCounter(start = NOW) {
  const fake = fakeStorage();
  const clock = { now: start };
  class Timed extends ChatCounter {
    protected override now(): number {
      return clock.now;
    }
  }
  return { counter: new Timed({ storage: fake.storage }, {}), clock, ...fake };
}

describe("a caller's mark", () => {
  test("is the first 16 hex characters of SHA-256 of the salt and the address", async () => {
    const expected = createHash("sha256")
      .update(`salty${ADDRESS}`)
      .digest("hex")
      .slice(0, 16);
    expect(await callerMark("salty", ADDRESS)).toBe(expected);
    expect(await callerMark("salty", ADDRESS)).toMatch(/^[0-9a-f]{16}$/);
  });

  test("changes with the salt", async () => {
    expect(await callerMark("one", ADDRESS)).not.toBe(
      await callerMark("two", ADDRESS),
    );
  });
});

describe("the hour and the day", () => {
  test("are in UTC", () => {
    expect(hourOf(NOW)).toBe("2026-12-06T14");
    expect(dayOf(NOW)).toBe("2026-12-06");
  });
});

describe.each([
  ["MemoryCounter", () => new MemoryCounter()],
  ["ChatCounter", () => chatCounter().counter],
])("%s", (_, make) => {
  test("an hour's salt is made at random once, and kept for the hour", async () => {
    const counter = make();
    const salt = await counter.salt("2026-12-06T14");
    expect(salt).toMatch(/^[0-9a-f]{32}$/);
    expect(await counter.salt("2026-12-06T14")).toBe(salt);
    expect(await make().salt("2026-12-06T14")).not.toBe(salt);
  });

  test("a new hour has a new salt", async () => {
    const counter = make();
    const first = await counter.salt("2026-12-06T14");
    expect(await counter.salt("2026-12-06T15")).not.toBe(first);
  });

  test("counts each caller's hits in an hour", async () => {
    const counter = make();
    expect(await counter.hit("aaaa", "2026-12-06T14")).toBe(1);
    expect(await counter.hit("aaaa", "2026-12-06T14")).toBe(2);
    expect(await counter.hit("bbbb", "2026-12-06T14")).toBe(1);
    expect(await counter.hit("aaaa", "2026-12-06T15")).toBe(1);
  });

  test("adds a day's dollars", async () => {
    const counter = make();
    expect(await counter.spent("2026-12-06")).toBe(0);
    expect(await counter.spend("2026-12-06", 0.25)).toBeCloseTo(0.25, 10);
    expect(await counter.spend("2026-12-06", 0.5)).toBeCloseTo(0.75, 10);
    expect(await counter.spent("2026-12-06")).toBeCloseTo(0.75, 10);
    expect(await counter.spent("2026-12-07")).toBe(0);
  });
});

describe("ChatCounter's alarm", () => {
  test("is set for the next hour when it first stores something", async () => {
    const { counter, alarm } = chatCounter();
    await counter.salt(hourOf(NOW));
    expect(alarm()).toBe(Date.UTC(2026, 11, 6, 15));
  });

  test("deletes old hours and old days, and keeps this hour and today", async () => {
    const { counter, clock, data, alarm } = chatCounter();
    await counter.salt("2026-12-06T14");
    await counter.hit("aaaa", "2026-12-06T14");
    await counter.spend("2026-12-06", 1);
    await counter.spend("2026-12-05", 1);
    clock.now = NOW + HOUR;
    await counter.salt("2026-12-06T15");
    await counter.hit("bbbb", "2026-12-06T15");
    await counter.alarm();
    expect([...data.keys()].sort()).toEqual([
      "day:2026-12-06",
      "hit:2026-12-06T15:bbbb",
      "salt:2026-12-06T15",
    ]);
    expect(alarm()).toBe(Date.UTC(2026, 11, 6, 16));
  });

  test("leaves no alarm once nothing is left", async () => {
    const { counter, clock, data, storage } = chatCounter();
    await counter.hit("aaaa", "2026-12-06T14");
    clock.now = NOW + 2 * 24 * HOUR;
    // The runtime clears an alarm as it fires. Mark it, to see none is set.
    await storage.setAlarm(0);
    await counter.alarm();
    expect(data.size).toBe(0);
    expect(await storage.getAlarm()).toBe(0);
  });
});

describe("the address is never stored", () => {
  test("in MemoryCounter: only the mark", async () => {
    const { deps, counter } = makeDeps({
      driver: fakeDriver([says("Hello.")]),
    });
    await runChat({ talk: talk("We fax letters."), script: null }, deps);
    const held = counter.held();
    const mark = await callerMark(await counter.salt(hourOf(NOW)), ADDRESS);
    expect(held).toContain(mark);
    expect(held).not.toContain(ADDRESS);
  });

  test("in ChatCounter's storage: only the mark", async () => {
    const { counter, data } = chatCounter();
    const namespace = {
      idFromName: (name: string) => name,
      get: () => counter,
    };
    const { deps } = makeDeps({
      counter: durableCounter(namespace),
      driver: fakeDriver([says("Hello.")]),
    });
    await runChat({ talk: talk("We fax letters."), script: null }, deps);
    const stored = JSON.stringify([...data]);
    const mark = await callerMark(
      String(data.get(`salt:${hourOf(NOW)}`)),
      ADDRESS,
    );
    expect([...data.keys()]).toContain(`hit:${hourOf(NOW)}:${mark}`);
    expect(stored).not.toContain(ADDRESS);
  });
});
