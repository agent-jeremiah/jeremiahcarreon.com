import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import { barsOf, checkValue, encodeCode128, QUIET_MODULES } from "./code128";

// A real barcode reader is the judge. It runs from the package's own
// file, with no network.
beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const wasm = readFileSync(
    require.resolve("zxing-wasm/reader/zxing_reader.wasm"),
  );
  await prepareZXingModule({
    overrides: { wasmBinary: new Uint8Array(wasm).buffer },
    fireImmediately: true,
  });
});

/** Draws the modules the way the page does, and reads them back. */
async function scan(modules: string, pixelsPerModule = 2): Promise<string[]> {
  const quiet = "0".repeat(QUIET_MODULES);
  const row = Array.from(quiet + modules + quiet).flatMap((module) =>
    Array<number>(pixelsPerModule).fill(module === "1" ? 0 : 255),
  );
  const height = 24;
  const data = new Uint8ClampedArray(row.length * height * 4);
  for (let y = 0; y < height; y++) {
    row.forEach((shade, x) => {
      data.set([shade, shade, shade, 255], (y * row.length + x) * 4);
    });
  }
  const found = await readBarcodes(
    { data, width: row.length, height, colorSpace: "srgb" },
    { formats: ["Code128"] },
  );
  return found.map((result) => result.text);
}

describe("the shape of a Code 128 barcode", () => {
  test("a text of n characters takes 11 modules each, plus 35", () => {
    expect(encodeCode128("4b825dc")).toHaveLength(7 * 11 + 35);
    expect(encodeCode128("a")).toHaveLength(11 + 35);
  });

  test("it is made of bars and spaces only", () => {
    expect(encodeCode128("4b825dc")).toMatch(/^[01]+$/);
  });

  test("it starts and ends with a bar, so the quiet zones are its edges", () => {
    const modules = encodeCode128("4b825dc");
    expect(modules.startsWith("1")).toBe(true);
    expect(modules.endsWith("1")).toBe(true);
  });

  test("the quiet zone is 10 modules, as the label standard asks", () => {
    expect(QUIET_MODULES).toBe(10);
  });
});

describe("a real reader scans what it draws", () => {
  test("a short commit ID", async () => {
    expect(await scan(encodeCode128("4b825dc"))).toEqual(["4b825dc"]);
  });

  test("every character a commit ID can hold", async () => {
    expect(await scan(encodeCode128("0123456789abcdef"))).toEqual([
      "0123456789abcdef",
    ]);
  });

  test("every printable ASCII character", async () => {
    const all = Array.from({ length: 95 }, (_, index) =>
      String.fromCharCode(32 + index),
    ).join("");
    for (let start = 0; start < all.length; start += 19) {
      // Wrapped in letters, so a text never starts or ends with a space.
      const text = `x${all.slice(start, start + 19)}x`;
      expect(await scan(encodeCode128(text))).toEqual([text]);
    }
  });

  test("texts chosen so that every possible check character gets used", async () => {
    const seen = new Set<number>();
    for (let number = 0; seen.size < 103; number++) {
      expect(number).toBeLessThan(5000);
      const text = number.toString(16).padStart(7, "0");
      const check = checkValue(text);
      if (seen.has(check)) continue;
      seen.add(check);
      expect(await scan(encodeCode128(text))).toEqual([text]);
    }
    expect(seen.size).toBe(103);
  });

  test("at 3 pixels per module too", async () => {
    expect(await scan(encodeCode128("4b825dc"), 3)).toEqual(["4b825dc"]);
  });
});

describe("the barcode in the Phase 0 mock", () => {
  // The mock's barcode for 4b825dc was made by another tool and scanned
  // in Phase 0. This encoder has to draw the same bars. The mock draws
  // each module 2 units wide.
  test("matches bar for bar", () => {
    const svg = readFileSync(
      join(
        import.meta.dirname,
        "../../../docs/design/mocks/assets/commit-code128-small.svg",
      ),
      "utf8",
    );
    const mock = new Set<number>();
    for (const path of svg.matchAll(/stroke-width="(\d+)" d="([^"]+)"/g)) {
      const width = Number(path[1]);
      for (const line of path[2].matchAll(/M(\d+) /g)) {
        const center = Number(line[1]);
        for (let x = center - width / 2; x < center + width / 2; x++) {
          mock.add(x);
        }
      }
    }
    expect(mock.size).toBeGreaterThan(0);

    const mine = new Set<number>();
    Array.from(encodeCode128("4b825dc")).forEach((module, index) => {
      if (module === "1") {
        mine.add(index * 2);
        mine.add(index * 2 + 1);
      }
    });
    const inOrder = (set: Set<number>) => [...set].sort((a, b) => a - b);
    expect(inOrder(mine)).toEqual(inOrder(mock));
  });
});

describe("text it can't draw", () => {
  const nothing = /no text to draw/;
  const cantDraw = /character a barcode can't draw/;

  test.each([
    ["an empty text", "", nothing],
    ["a letter with an accent", "caf\u00e9", cantDraw],
    ["a line break", "4b82\n5dc", cantDraw],
    ["a tab", "4b82\t5dc", cantDraw],
    ["the delete character", "4b82\u007f", cantDraw],
    ["an emoji", "ok \u{1F44D}", cantDraw],
  ])("%s is refused, and the message says why", (_label, text, why) => {
    expect(() => encodeCode128(text)).toThrow(why);
  });
});

describe("turning modules into bars for the page", () => {
  test("each run of dark modules becomes one bar", () => {
    expect(barsOf("1101000")).toEqual([
      { at: 0, width: 2 },
      { at: 3, width: 1 },
    ]);
  });

  test("the bars of a real barcode add up to its dark modules", () => {
    const modules = encodeCode128("4b825dc");
    const dark = barsOf(modules).reduce((sum, bar) => sum + bar.width, 0);
    expect(dark).toBe(
      Array.from(modules).filter((module) => module === "1").length,
    );
  });

  test("a barcode has three bars for each character, and four at the end", () => {
    // Start, seven characters, and the check character: 9 x 3. Stop: 4.
    expect(barsOf(encodeCode128("4b825dc"))).toHaveLength(9 * 3 + 4);
  });
});
