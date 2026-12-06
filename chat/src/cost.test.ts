import { describe, expect, test } from "vitest";
import { costOf, type Usage } from "./cost.ts";

// A reply's cost, from its usage and the price table read on 2026-12-06.
// Each expected number is worked by hand from the table, per million
// tokens: input, 5-minute cache write, 1-hour cache write, cache read,
// output.

const usage = (more: Partial<Usage>): Usage => ({
  input_tokens: 0,
  output_tokens: 0,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
  ...more,
});

const MILLION = 1_000_000;

describe("each class of token", () => {
  test.each([
    ["claude-sonnet-5-5", "input_tokens", 2],
    ["claude-sonnet-5-5", "cache_creation_input_tokens", 2.5],
    ["claude-sonnet-5-5", "cache_read_input_tokens", 0.1],
    ["claude-sonnet-5-5", "output_tokens", 10],
    ["claude-opus-5-5", "input_tokens", 4],
    ["claude-opus-5-5", "cache_creation_input_tokens", 5],
    ["claude-opus-5-5", "cache_read_input_tokens", 0.2],
    ["claude-opus-5-5", "output_tokens", 20],
    ["claude-haiku-5-5", "input_tokens", 0.1],
    ["claude-haiku-5-5", "cache_creation_input_tokens", 0.125],
    ["claude-haiku-5-5", "cache_read_input_tokens", 0.01],
    ["claude-haiku-5-5", "output_tokens", 0.5],
  ] as const)("%s: a million of %s cost $%s", (model, kind, dollars) => {
    // Haiku's first tier is for prompts up to 100,000, so it is checked
    // on 100,000 tokens, times ten.
    if (model === "claude-haiku-5-5" && kind !== "output_tokens") {
      expect(costOf(model, usage({ [kind]: 100_000 })) * 10).toBeCloseTo(
        dollars,
        10,
      );
      return;
    }
    expect(costOf(model, usage({ [kind]: MILLION }))).toBeCloseTo(dollars, 10);
  });

  test("a whole reply adds its classes", () => {
    const reply = usage({
      input_tokens: 2_000,
      cache_creation_input_tokens: 10_000,
      cache_read_input_tokens: 30_000,
      output_tokens: 800,
    });
    // 2,000 x 2 + 10,000 x 2.5 + 30,000 x 0.1 + 800 x 10 = 40,000.
    expect(costOf("claude-sonnet-5-5", reply)).toBeCloseTo(0.04, 10);
  });

  test("cache writes are 5-minute unless the call said an hour", () => {
    const writes = usage({ cache_creation_input_tokens: MILLION });
    expect(costOf("claude-sonnet-5-5", writes)).toBeCloseTo(2.5, 10);
    expect(costOf("claude-sonnet-5-5", writes, "1h")).toBeCloseTo(4, 10);
    expect(costOf("claude-opus-5-5", writes, "1h")).toBeCloseTo(8, 10);
  });

  test("no usage costs nothing", () => {
    expect(costOf("claude-sonnet-5-5", usage({}))).toBe(0);
  });
});

describe("Haiku's two tiers", () => {
  test("a prompt of exactly 100,000 tokens is the first tier", () => {
    const reply = usage({ input_tokens: 100_000, output_tokens: 1_000 });
    // 100,000 x 0.10 + 1,000 x 0.50 = 10,500.
    expect(costOf("claude-haiku-5-5", reply)).toBeCloseTo(0.0105, 10);
  });

  test("one token more is the second tier, for every class", () => {
    const reply = usage({ input_tokens: 100_001, output_tokens: 1_000 });
    // 100,001 x 0.50 + 1,000 x 2.50 = 52,500.5.
    expect(costOf("claude-haiku-5-5", reply)).toBeCloseTo(0.0525005, 10);
  });

  test("cache reads and writes count toward the prompt's size", () => {
    const reply = usage({
      input_tokens: 10,
      cache_read_input_tokens: 90_000,
      cache_creation_input_tokens: 10_000,
    });
    // 100,010 in the prompt: 10 x 0.50 + 90,000 x 0.05 + 10,000 x 0.625.
    expect(costOf("claude-haiku-5-5", reply)).toBeCloseTo(0.010755, 10);
  });

  test("the second tier's hour-long cache write is $1", () => {
    const reply = usage({ cache_creation_input_tokens: 200_000 });
    expect(costOf("claude-haiku-5-5", reply, "1h")).toBeCloseTo(0.2, 10);
  });

  test("output alone never reaches the second tier", () => {
    const reply = usage({ input_tokens: 10, output_tokens: 200_000 });
    expect(costOf("claude-haiku-5-5", reply)).toBeCloseTo(0.100001, 10);
  });
});

test("a model with no price throws, so it is never counted as free", () => {
  expect(() => costOf("claude-unknown", usage({ output_tokens: 1 }))).toThrow();
  expect(() => costOf("toString", usage({ output_tokens: 1 }))).toThrow();
});
