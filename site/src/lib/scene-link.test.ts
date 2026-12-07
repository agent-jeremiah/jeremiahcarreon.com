import { describe, expect, test } from "vitest";
import { EXAMPLE_SCRIPT, encodeScript } from "./scene-schema";
import { scriptFromHash } from "./scene-link";

// A link to /create with a script after #scene= opens that drawing. The MCP
// server hands these links out after each check ("Play it here"), and the
// evals write one per talk. Until now the page never read them, so every
// one opened an empty stage (direction/27). The page draws only a script
// that passes the same check the server runs. Serious: a link is words
// from anyone, and this decides what the stage will play.

describe("a script from the page's address", () => {
  test("a link made from a good script gives that script back", () => {
    const hash = `#scene=${encodeScript(EXAMPLE_SCRIPT)}`;
    expect(scriptFromHash(hash)).toEqual(EXAMPLE_SCRIPT);
  });

  test("an address with no script, or something else after the #, gives nothing", () => {
    for (const hash of ["", "#", "#scene=", "#plan", "#other=abc"]) {
      expect(scriptFromHash(hash), hash).toBeNull();
    }
  });

  test("text that is not a script gives nothing", () => {
    for (const carried of [
      "not base64!",
      encodeScript("a string"),
      encodeScript([1, 2, 3]),
    ]) {
      expect(scriptFromHash(`#scene=${carried}`), carried).toBeNull();
    }
  });

  test("a script that fails the server's check gives nothing", () => {
    const bad = {
      ...EXAMPLE_SCRIPT,
      cast: [{ id: "x", object: "no-such-thing", label: "X" }],
    };
    expect(scriptFromHash(`#scene=${encodeScript(bad)}`)).toBeNull();
  });
});
