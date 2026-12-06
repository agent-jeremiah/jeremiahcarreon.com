import { describe, expect, test } from "vitest";
import { copyAddress, LABEL, SHOWN_FOR } from "./copy-address.ts";

const address = "me@jeremiahcarreon.com";

describe("copying my address", () => {
  test("puts exactly the address on the clipboard, and says so in two words", async () => {
    const written: string[] = [];
    const result = await copyAddress(address, {
      writeText: (text) => {
        written.push(text);
        return Promise.resolve();
      },
    });
    expect(written).toEqual([address]);
    expect(result).toEqual({
      ok: true,
      label: "Copied",
      said: "Address copied.",
    });
  });

  test("when the browser says no, reads the address out instead, and the button keeps its words", async () => {
    const result = await copyAddress(address, {
      writeText: () => Promise.reject(new Error("Not allowed.")),
    });
    expect(result).toEqual({
      ok: false,
      label: "Copy address",
      said: "I could not copy it. The address is me@jeremiahcarreon.com.",
    });
  });

  test("when the browser has no clipboard at all, does the same", async () => {
    const result = await copyAddress(address, undefined);
    expect(result.ok).toBe(false);
    expect(result.said).toBe(
      "I could not copy it. The address is me@jeremiahcarreon.com.",
    );
  });

  test("the button's words are sentence case and say what it does, and 'Copied' shows for two seconds", () => {
    expect(LABEL).toBe("Copy address");
    expect(SHOWN_FOR).toBe(2000);
  });
});
