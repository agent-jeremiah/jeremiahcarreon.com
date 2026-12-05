import { describe, expect, test } from "vitest";
import { wrap } from "./wrap";

describe("breaking text into lines", () => {
  test("a short text is one line", () => {
    expect(wrap("Shipped it.", 72)).toEqual(["Shipped it."]);
  });

  test("a long text breaks at spaces, and no line is over the width", () => {
    const text = "one two three four five six seven eight nine ten";
    const lines = wrap(text, 14);
    expect(lines).toEqual([
      "one two three",
      "four five six",
      "seven eight",
      "nine ten",
    ]);
    expect(lines.join(" ")).toBe(text);
  });

  test("a word longer than the width gets a line of its own, unbroken", () => {
    expect(wrap("see https://example.com/a/very/long/address now", 12)).toEqual(
      ["see", "https://example.com/a/very/long/address", "now"],
    );
  });

  test("an em dash counts as one character", () => {
    expect(wrap("ab—cd ef", 5)).toEqual(["ab—cd", "ef"]);
  });

  test("an empty text gives no lines", () => {
    expect(wrap("", 72)).toEqual([]);
  });
});
