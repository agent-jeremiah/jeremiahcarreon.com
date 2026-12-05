// Makes one real request, with a time limit. The check that asks GitHub
// about the signing key uses it.
//
// Not written yet. The tests in request.test.ts say what it must do.

import type { Get } from "./signing-key.ts";

/** A request that gives up after this many milliseconds. Not written yet. */
export function requestWithin(milliseconds: number): Get {
  return () =>
    Promise.reject(new Error(`Not written yet (${String(milliseconds)}).`));
}
