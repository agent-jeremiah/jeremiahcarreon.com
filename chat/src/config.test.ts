import { describe, expect, test } from "vitest";
import { configFrom, PRICES } from "./config.ts";

// Direction/27: the model comes from CHAT_MODEL, with Sonnet 5.5 when it is
// not set. Only a model with a price is used, since the Worker's day cap
// counts dollars from it. Routine.

describe("the config from the environment", () => {
  test("the model is CHAT_MODEL when it has a price", () => {
    expect(
      configFrom({ CHAT_MODE: "live", CHAT_MODEL: "claude-haiku-5-5" }).model,
    ).toBe("claude-haiku-5-5");
  });

  test("Sonnet 5.5 when CHAT_MODEL is not set, is empty, or has no price", () => {
    for (const model of [undefined, "", "claude-no-such-model"]) {
      expect(
        configFrom({ CHAT_MODE: "live", CHAT_MODEL: model }).model,
        String(model),
      ).toBe("claude-sonnet-5-5");
    }
    expect(Object.hasOwn(PRICES.models, "claude-sonnet-5-5")).toBe(true);
  });
});
