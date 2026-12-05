// Makes one real request, with a time limit. The check that asks GitHub
// about the signing key uses it, and so does the check of the live files.
//
// It hands back whatever answer came, with any status. It fails only when
// no answer came, and then it gives the plain reason.

import type { GetBytes } from "./live-files.ts";
import type { Get } from "./signing-key.ts";

/** Why a request got no answer, in plain words. */
function reasonOf(error: unknown, milliseconds: number): string {
  if (error instanceof Error && error.name === "TimeoutError") {
    return `It took longer than ${String(milliseconds / 1000)} seconds.`;
  }
  // fetch itself says only "fetch failed". The real reason is one level
  // down, in `cause`. When a name leads to more than one address, the
  // reason for each address is one level further down.
  let reason = error instanceof Error ? error.message : String(error);
  let next: unknown = error instanceof Error ? error.cause : undefined;
  while (next instanceof Error) {
    if (next.message !== "") reason = next.message;
    const inner: unknown =
      next instanceof AggregateError ? next.errors[0] : undefined;
    next = inner ?? next.cause;
  }
  return reason;
}

/** A request that gives up when no full answer came in this many milliseconds. */
export function requestWithin(milliseconds: number): Get {
  return async (url, headers) => {
    try {
      const response = await fetch(url, {
        headers,
        // A redirect points at another address. This hands it back as the
        // answer it is, and does not go there.
        redirect: "manual",
        // The limit covers the whole answer, the body too.
        signal: AbortSignal.timeout(milliseconds),
      });
      return { status: response.status, body: await response.text() };
    } catch (error) {
      throw new Error(reasonOf(error, milliseconds), { cause: error });
    }
  };
}

/** The same, for an answer whose bytes matter. The body comes back as it was sent. */
export function requestBytesWithin(milliseconds: number): GetBytes {
  return async (url, headers) => {
    try {
      const response = await fetch(url, {
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(milliseconds),
      });
      return {
        status: response.status,
        body: new Uint8Array(await response.arrayBuffer()),
      };
    } catch (error) {
      throw new Error(reasonOf(error, milliseconds), { cause: error });
    }
  };
}
