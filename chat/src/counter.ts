// The chat's counts: turns from one caller in an hour, and dollars spent in
// a day. The Worker stores nothing a visitor typed. These counts are all it
// keeps, and a caller is known only by a mark.
//
// A caller's mark is the first 16 hex characters of SHA-256 of the hour's
// salt and their address. The salt is made at random the first time an
// hour asks, and dropped after it. So a mark can't be turned back into an
// address, and can't be matched across hours. The address itself is never
// stored and never logged.
//
// MemoryCounter is for the local bundle and the tests. ChatCounter, in
// durable.ts, is the Durable Object for Cloudflare. This file needs no
// Cloudflare, so a Node server can use it.

export interface Counter {
  /** The hour's salt, made at random the first time the hour asks. */
  salt(hour: string): Promise<string>;
  /** This caller's count this hour, after this hit. */
  hit(mark: string, hour: string): Promise<number>;
  /** The day's total after adding. */
  spend(day: string, dollars: number): Promise<number>;
  spent(day: string): Promise<number>;
}

/** The hour a moment falls in, in UTC, such as 2026-12-06T14. */
export const hourOf = (ms: number): string =>
  new Date(ms).toISOString().slice(0, 13);

/** The day a moment falls in, in UTC, such as 2026-12-06. */
export const dayOf = (ms: number): string =>
  new Date(ms).toISOString().slice(0, 10);

const hex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/** 16 random bytes as hex, from Web Crypto. */
export function randomSalt(): string {
  return hex(crypto.getRandomValues(new Uint8Array(16)));
}

/** A caller's mark: the first 16 hex characters of SHA-256(salt + address). */
export async function callerMark(
  salt: string,
  address: string,
): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(salt + address),
  );
  return hex(new Uint8Array(digest)).slice(0, 16);
}

/** The counts in memory. Each hour and day drops the ones before it. */
export class MemoryCounter implements Counter {
  #hour = "";
  #salt = "";
  #hits = new Map<string, number>();
  #days = new Map<string, number>();

  #turnHour(hour: string): void {
    if (hour === this.#hour) return;
    this.#hour = hour;
    this.#salt = randomSalt();
    this.#hits.clear();
  }

  salt(hour: string): Promise<string> {
    this.#turnHour(hour);
    return Promise.resolve(this.#salt);
  }

  hit(mark: string, hour: string): Promise<number> {
    this.#turnHour(hour);
    const count = (this.#hits.get(mark) ?? 0) + 1;
    this.#hits.set(mark, count);
    return Promise.resolve(count);
  }

  spend(day: string, dollars: number): Promise<number> {
    for (const old of this.#days.keys()) {
      if (old !== day) this.#days.delete(old);
    }
    const total = (this.#days.get(day) ?? 0) + dollars;
    this.#days.set(day, total);
    return Promise.resolve(total);
  }

  spent(day: string): Promise<number> {
    return Promise.resolve(this.#days.get(day) ?? 0);
  }

  /** Everything it holds, as text, so a test can search it. */
  held(): string {
    return JSON.stringify({
      hour: this.#hour,
      salt: this.#salt,
      hits: [...this.#hits],
      days: [...this.#days],
    });
  }
}
