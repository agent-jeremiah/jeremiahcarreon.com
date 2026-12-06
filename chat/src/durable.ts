// ChatCounter: the chat's counts on Cloudflare, in a Durable Object with
// SQLite storage, read and written through ctx.storage. One object holds
// them all, by the name "chat". It keeps an hour's salt and its callers'
// marks, and a day's dollars. An alarm deletes old hours and days, and
// comes back each hour while anything is left.
//
// Keys:
//   salt:<hour>          the hour's salt
//   hit:<hour>:<mark>    one caller's count in that hour
//   day:<day>            the day's dollars

import { DurableObject } from "cloudflare:workers";
import type { DurableObjectNamespace } from "./cloudflare.ts";
import { hourOf, dayOf, randomSalt, type Counter } from "./counter.ts";

const HOUR = 60 * 60 * 1000;

export class ChatCounter extends DurableObject implements Counter {
  /** The time now. A test may give its own. */
  protected now(): number {
    return Date.now();
  }

  async #tidyLater(): Promise<void> {
    const storage = this.ctx.storage;
    if ((await storage.getAlarm()) === null) {
      const now = this.now();
      await storage.setAlarm(now - (now % HOUR) + HOUR);
    }
  }

  async salt(hour: string): Promise<string> {
    const key = `salt:${hour}`;
    const kept = await this.ctx.storage.get<string>(key);
    if (kept !== undefined) return kept;
    const made = randomSalt();
    await this.ctx.storage.put(key, made);
    await this.#tidyLater();
    return made;
  }

  async hit(mark: string, hour: string): Promise<number> {
    const key = `hit:${hour}:${mark}`;
    const count = ((await this.ctx.storage.get<number>(key)) ?? 0) + 1;
    await this.ctx.storage.put(key, count);
    await this.#tidyLater();
    return count;
  }

  async spend(day: string, dollars: number): Promise<number> {
    const key = `day:${day}`;
    const total = ((await this.ctx.storage.get<number>(key)) ?? 0) + dollars;
    await this.ctx.storage.put(key, total);
    await this.#tidyLater();
    return total;
  }

  async spent(day: string): Promise<number> {
    return (await this.ctx.storage.get<number>(`day:${day}`)) ?? 0;
  }

  /** Deletes every hour before this one and every day before today. */
  async alarm(): Promise<void> {
    const storage = this.ctx.storage;
    const now = this.now();
    const hour = hourOf(now);
    const day = dayOf(now);
    const old: string[] = [];
    let left = 0;
    for (const [prefix, current] of [
      ["salt:", hour],
      ["hit:", hour],
      ["day:", day],
    ] as const) {
      for (const key of (await storage.list({ prefix })).keys()) {
        const when = key.slice(prefix.length, prefix.length + current.length);
        if (when < current) old.push(key);
        else left += 1;
      }
    }
    if (old.length > 0) await storage.delete(old);
    if (left > 0) await storage.setAlarm(now - (now % HOUR) + HOUR);
  }
}

/** The Counter a Worker reads, through the binding to ChatCounter. */
export function durableCounter(
  namespace: DurableObjectNamespace<Counter>,
): Counter {
  const stub = () => namespace.get(namespace.idFromName("chat"));
  return {
    salt: (hour) => stub().salt(hour),
    hit: (mark, hour) => stub().hit(mark, hour),
    spend: (day, dollars) => stub().spend(day, dollars),
    spent: (day) => stub().spent(day),
  };
}
