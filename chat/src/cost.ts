// What one reply cost, from the API's own usage numbers and the price
// table in config.ts. The day's cap adds these up.

import { PRICES, type Price } from "./config.ts";

/** A reply's usage, as the Claude Messages API counts it. */
export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
}

export const NO_USAGE: Usage = {
  input_tokens: 0,
  output_tokens: 0,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
};

/**
 * A reply's cost in US dollars. Cache writes are 5-minute unless the call
 * said otherwise. A model with no price throws, so the day's cap is never
 * counted as free by mistake.
 */
export function costOf(
  model: string,
  usage: Usage,
  cacheWrite: "5m" | "1h" = "5m",
  prices: Readonly<Record<string, Price>> = PRICES.models,
): number {
  const price = Object.hasOwn(prices, model) ? prices[model] : undefined;
  if (price === undefined) throw new Error("There is no price for that model.");
  const prompt =
    usage.input_tokens +
    usage.cache_read_input_tokens +
    usage.cache_creation_input_tokens;
  const rates =
    price.over !== undefined && prompt > price.over.tokens
      ? price.over.rates
      : price.rates;
  const write = cacheWrite === "1h" ? rates.cacheWrite1h : rates.cacheWrite5m;
  const millionths =
    usage.input_tokens * rates.input +
    usage.cache_creation_input_tokens * write +
    usage.cache_read_input_tokens * rates.cacheRead +
    usage.output_tokens * rates.output;
  return millionths / 1_000_000;
}
