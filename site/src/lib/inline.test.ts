import { describe, expect, test } from "vitest";
import { plainText, segmentsOf } from "./inline";

describe("bold text in a sentence", () => {
  test("a sentence with no bold is one plain piece", () => {
    expect(segmentsOf("Shipped it.")).toEqual([
      { text: "Shipped it.", strong: false },
    ]);
  });

  test("a bold lead-in comes out as its own piece, without the stars", () => {
    expect(segmentsOf("**Ownership:** Shipped it.")).toEqual([
      { text: "Ownership:", strong: true },
      { text: " Shipped it.", strong: false },
    ]);
  });

  test("bold in the middle, and more than once", () => {
    expect(segmentsOf("a **b** c **d**")).toEqual([
      { text: "a ", strong: false },
      { text: "b", strong: true },
      { text: " c ", strong: false },
      { text: "d", strong: true },
    ]);
  });

  test("the pieces put back together are the sentence without its stars", () => {
    const sentence = "**Billing:** Saved $1,000/month (>90% of it) & more.";
    const joined = segmentsOf(sentence)
      .map((piece) => piece.text)
      .join("");
    expect(joined).toBe("Billing: Saved $1,000/month (>90% of it) & more.");
    expect(plainText(sentence)).toBe(joined);
  });

  test("signs that mean something in HTML stay as they are", () => {
    expect(plainText('a < b & c > d "quoted"')).toBe('a < b & c > d "quoted"');
  });

  test.each([
    ["a pair that never closes", "**Lead-in: then the rest."],
    ["a single star", "a * b"],
    ["empty bold", "**** then"],
  ])("%s stops the build, and says why", (_label, text) => {
    expect(() => segmentsOf(text)).toThrow(
      /bold marks are not in matched pairs/,
    );
  });
});
