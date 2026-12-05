import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { beforeAll, describe, expect, test } from "vitest";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import {
  prepareZXingModule as prepareWriter,
  writeBarcode,
} from "zxing-wasm/writer";
import {
  drawQr,
  encodeQr,
  pathOf,
  QR_MASKS,
  QR_MOST_CHARACTERS,
  QR_QUIET_MODULES,
  type QrModules,
} from "./qr";

// Someone else's code is the judge, twice over. A real reader has to read
// back what the encoder draws. And a real writer, asked for the same code,
// has to draw the very same modules. Both come from zxing-wasm and run
// from the package's own files, with no network.
beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const file = (name: string) =>
    new Uint8Array(readFileSync(require.resolve(name))).buffer;
  await prepareZXingModule({
    overrides: { wasmBinary: file("zxing-wasm/reader/zxing_reader.wasm") },
    fireImmediately: true,
  });
  await prepareWriter({
    overrides: { wasmBinary: file("zxing-wasm/writer/zxing_writer.wasm") },
    fireImmediately: true,
  });
});

const ADDRESS = "https://jeremiahcarreon.com/verify";

/** Small letters and marks only, so a writer has one way to hold the text. */
const lower = (length: number) =>
  "https://jeremiahcarreon.com/a-page_with~marks?and=more".slice(0, length);

/** The modules as text, one line for each row. */
const show = (modules: QrModules) =>
  modules
    .map((row) => row.map((dark) => (dark ? "#" : ".")).join(""))
    .join("\n");

/** Draws the modules the way the page does, and reads them back. */
async function scan(
  modules: QrModules,
  pixelsPerModule = 3,
  quiet = QR_QUIET_MODULES,
) {
  const side = (modules.length + 2 * quiet) * pixelsPerModule;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  modules.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (!dark) return;
      for (let dy = 0; dy < pixelsPerModule; dy++) {
        for (let dx = 0; dx < pixelsPerModule; dx++) {
          const at =
            ((y + quiet) * pixelsPerModule + dy) * side +
            (x + quiet) * pixelsPerModule +
            dx;
          data.set([0, 0, 0, 255], at * 4);
        }
      }
    });
  });
  return readBarcodes(
    { data, width: side, height: side, colorSpace: "srgb" },
    { formats: ["QRCode"] },
  );
}

/** The same code from the other writer, as modules. */
async function theirs(text: string): Promise<QrModules> {
  const written = await writeBarcode(text, {
    format: "QRCode",
    options: "ecLevel=M",
    scale: 1,
    addQuietZones: false,
  });
  expect(written.error).toBe("");
  const { data, width, height } = written.symbol;
  expect(width).toBe(height);
  return Array.from({ length: height }, (_, y) =>
    Array.from(data.slice(y * width, (y + 1) * width), (shade) => shade === 0),
  );
}

/** What the reader says of a code besides its text. */
interface Extra {
  Version: string;
  ECLevel: string;
  /** The share of the code's error correction that was not needed, from 0 to 1. */
  UEC: number;
}

describe("a real reader", () => {
  test("reads the address of the verify page, and finds the level and the size the encoder means", async () => {
    const found = await scan(encodeQr(ADDRESS));
    expect(found.map((result) => result.text)).toEqual([ADDRESS]);
    const extra = JSON.parse(found[0].extra) as Extra;
    expect(extra.ECLevel).toBe("M");
    expect(extra.Version).toBe("3");
  });

  test("needs none of the code's error correction to read it: no module is wrong", async () => {
    for (const length of [1, 14, 15, 26, 27, 42]) {
      for (let mask = 0; mask < QR_MASKS; mask++) {
        const [found] = await scan(drawQr(lower(length), mask));
        expect(found.text).toBe(lower(length));
        expect((JSON.parse(found.extra) as Extra).UEC).toBe(1);
      }
    }
  });

  test("the reader would notice a wrong module: with one flipped, some error correction is used", async () => {
    const modules = encodeQr(ADDRESS);
    // A module in the middle of the data, well away from the fixed patterns.
    modules[15][15] = !modules[15][15];
    const [found] = await scan(modules);
    expect(found.text).toBe(ADDRESS);
    expect((JSON.parse(found.extra) as Extra).UEC).toBeLessThan(1);
  });

  test("reads a text of every length the encoder holds, from 1 character to 42", async () => {
    for (let length = 1; length <= QR_MOST_CHARACTERS; length++) {
      const text = lower(length);
      expect(text).toHaveLength(length);
      const found = await scan(encodeQr(text));
      expect(
        found.map((result) => result.text),
        `${String(length)} characters`,
      ).toEqual([text]);
    }
  });

  test("reads every printable ASCII character", async () => {
    const all = Array.from({ length: 95 }, (_, at) =>
      String.fromCharCode(32 + at),
    ).join("");
    for (let at = 0; at < all.length; at += 19) {
      // Marks at both ends keep a space from being the first or last character.
      const text = `[${all.slice(at, at + 19)}]`;
      const found = await scan(encodeQr(text));
      expect(
        found.map((result) => result.text),
        text,
      ).toEqual([text]);
    }
  });

  test("reads it at 2, 3, 4, and 6 pixels to a module", async () => {
    for (const pixels of [2, 3, 4, 6]) {
      const found = await scan(encodeQr(ADDRESS), pixels);
      expect(
        found.map((result) => result.text),
        `${String(pixels)} pixels`,
      ).toEqual([ADDRESS]);
    }
  });

  test("reads it with each of the eight masks, and each mask draws a different code", async () => {
    const drawn = new Set<string>();
    for (let mask = 0; mask < QR_MASKS; mask++) {
      const modules = drawQr(ADDRESS, mask);
      drawn.add(show(modules));
      const found = await scan(modules);
      expect(
        found.map((result) => result.text),
        `mask ${String(mask)}`,
      ).toEqual([ADDRESS]);
    }
    expect(drawn.size).toBe(8);
  });
});

describe("another writer, asked for the same code", () => {
  test("draws the very same modules for the verify page's address", async () => {
    expect(show(encodeQr(ADDRESS))).toBe(show(await theirs(ADDRESS)));
  });

  // The two may pick different masks. The standard's rule on what looks
  // like a corner square can be read in more than one way, and any of the
  // eight masks gives a good code. So for each text the other writer's
  // code has to be this encoder's code with exactly one of the masks.
  test("for a text of every length, from 1 character to 42, draws this encoder's code with one of the eight masks", async () => {
    let samePick = 0;
    for (let length = 1; length <= QR_MOST_CHARACTERS; length++) {
      const text = lower(length);
      const other = show(await theirs(text));
      const same = Array.from({ length: QR_MASKS }, (_, mask) => mask).filter(
        (mask) => show(drawQr(text, mask)) === other,
      );
      expect(same, `${String(length)} characters`).toHaveLength(1);
      if (show(encodeQr(text)) === other) samePick += 1;
    }
    // And they pick the same mask more often than not.
    expect(samePick).toBeGreaterThan(QR_MOST_CHARACTERS / 2);
  });
});

describe("the size of a code", () => {
  test("is 21 modules a side up to 14 characters, 25 up to 26, and 29 up to 42", () => {
    for (const [length, side] of [
      [1, 21],
      [14, 21],
      [15, 25],
      [26, 25],
      [27, 29],
      [42, 29],
    ] as const) {
      const modules = encodeQr(lower(length));
      expect(modules, `${String(length)} characters`).toHaveLength(side);
      for (const row of modules) expect(row).toHaveLength(side);
    }
  });
});

describe("the fixed patterns", () => {
  const corner = [
    "#######",
    "#.....#",
    "#.###.#",
    "#.###.#",
    "#.###.#",
    "#.....#",
    "#######",
  ].join("\n");

  /** A square part of a code, as text. */
  const part = (modules: QrModules, left: number, top: number, side: number) =>
    show(
      modules.slice(top, top + side).map((row) => row.slice(left, left + side)),
    );

  test("are three corner squares, each with a light edge on its inner sides", () => {
    for (const length of [5, 20, 40]) {
      const modules = encodeQr(lower(length));
      const size = modules.length;
      for (const [left, top] of [
        [0, 0],
        [size - 7, 0],
        [0, size - 7],
      ] as const) {
        expect(part(modules, left, top, 7)).toBe(corner);
      }
      // The light edge: the eighth row and column, next to each square.
      for (let at = 0; at < 8; at++) {
        expect(modules[7][at]).toBe(false);
        expect(modules[at][7]).toBe(false);
        expect(modules[7][size - 1 - at]).toBe(false);
        expect(modules[at][size - 8]).toBe(false);
        expect(modules[size - 8][at]).toBe(false);
        expect(modules[size - 1 - at][7]).toBe(false);
      }
    }
  });

  test("are two dotted lines between the squares, dark on even counts", () => {
    const modules = encodeQr(lower(40));
    expect(modules).toHaveLength(29);
    for (let at = 8; at < modules.length - 8; at++) {
      expect(modules[6][at], `row 6, column ${String(at)}`).toBe(at % 2 === 0);
      expect(modules[at][6], `column 6, row ${String(at)}`).toBe(at % 2 === 0);
    }
  });

  test("are one small square near the fourth corner, in the two larger sizes only", () => {
    const small = ["#####", "#...#", "#.#.#", "#...#", "#####"].join("\n");
    for (const length of [20, 40]) {
      const modules = encodeQr(lower(length));
      const size = modules.length;
      expect(part(modules, size - 9, size - 9, 5)).toBe(small);
    }
  });

  test("are one module that is always dark, above the bottom left square", () => {
    for (const length of [5, 20, 40]) {
      for (let mask = 0; mask < QR_MASKS; mask++) {
        const modules = drawQr(lower(length), mask);
        expect(modules[modules.length - 8][8]).toBe(true);
      }
    }
  });
});

describe("the bits that name the level and the mask", () => {
  /** The fifteen bits, read from one of the two places they are written. */
  function formatBits(modules: QrModules, copy: 1 | 2): number {
    const size = modules.length;
    let bits = 0;
    const put = (at: number, x: number, y: number) => {
      if (modules[y][x]) bits |= 1 << at;
    };
    if (copy === 1) {
      for (let at = 0; at <= 5; at++) put(at, 8, at);
      put(6, 8, 7);
      put(7, 8, 8);
      put(8, 7, 8);
      for (let at = 9; at < 15; at++) put(at, 14 - at, 8);
    } else {
      for (let at = 0; at < 8; at++) put(at, size - 1 - at, 8);
      for (let at = 8; at < 15; at++) put(at, 8, size - 15 + at);
    }
    return bits;
  }

  test("are written twice, and both copies say level M and the mask that was used", () => {
    for (let mask = 0; mask < QR_MASKS; mask++) {
      const modules = drawQr(ADDRESS, mask);
      const first = formatBits(modules, 1);
      expect(formatBits(modules, 2)).toBe(first);
      // The standard's pattern is taken off. The top five bits are then
      // two for the level, where M is 00, and three for the mask.
      expect((first ^ 0x5412) >>> 10).toBe(mask);
    }
  });

  test("are the standard's own fifteen bits for level M and each mask", () => {
    // The table of format information in the standard, for level M.
    const table = [
      0b101010000010010, 0b101000100100101, 0b101111001111100,
      0b101101101001011, 0b100010111111001, 0b100000011001110,
      0b100111110010111, 0b100101010100000,
    ];
    for (let mask = 0; mask < QR_MASKS; mask++) {
      expect(
        formatBits(drawQr(ADDRESS, mask), 1).toString(2).padStart(15, "0"),
      ).toBe(table[mask].toString(2).padStart(15, "0"));
    }
  });
});

describe("the mask", () => {
  test("is picked the same way every time: the same text gives the same code", () => {
    expect(encodeQr(ADDRESS)).toHaveLength(29);
    expect(show(encodeQr(ADDRESS))).toBe(show(encodeQr(ADDRESS)));
  });

  test("is one of the eight", () => {
    for (const length of [1, 14, 15, 26, 27, 42]) {
      const picked = show(encodeQr(lower(length)));
      const same = Array.from({ length: QR_MASKS }, (_, mask) => mask).filter(
        (mask) => show(drawQr(lower(length), mask)) === picked,
      );
      expect(same).toHaveLength(1);
    }
  });
});

describe("what the encoder refuses", () => {
  test("an empty text", () => {
    expect(() => encodeQr("")).toThrow("There is no text to draw.");
  });

  test("a text longer than 42 characters", () => {
    expect(() => encodeQr("x".repeat(43))).toThrow(
      "The text is 43 characters long. This QR code holds 42.",
    );
    expect(encodeQr("x".repeat(42))).toHaveLength(29);
  });

  test("a character that is not printable ASCII", () => {
    for (const text of [
      `caf${String.fromCharCode(233)}`,
      "tab\there",
      "line\nbreak",
      "\u{1f600}",
      "\u007f",
    ]) {
      expect(() => encodeQr(text), JSON.stringify(text)).toThrow(
        "The text holds a character this QR code can't draw.",
      );
    }
  });

  test("a mask that is not one of the eight", () => {
    for (const mask of [-1, 8, 1.5, Number.NaN]) {
      expect(() => drawQr(ADDRESS, mask)).toThrow(
        "A QR code has eight masks, numbered 0 to 7.",
      );
    }
  });
});

describe("the code as one SVG path", () => {
  /** The modules a path draws, read back from the path's own words. */
  function drawn(path: string, size: number): QrModules {
    const modules: QrModules = Array.from({ length: size }, () =>
      Array<boolean>(size).fill(false),
    );
    const runs = [...path.matchAll(/M(\d+) (\d+)h(\d+)v1H(\d+)z/g)];
    // The whole path is runs of that one shape, and nothing else.
    expect(runs.map((run) => run[0]).join("")).toBe(path);
    for (const [, x, y, width, back] of runs) {
      expect(back).toBe(x);
      for (let at = 0; at < Number(width); at++) {
        // No module is drawn twice.
        expect(modules[Number(y)][Number(x) + at]).toBe(false);
        modules[Number(y)][Number(x) + at] = true;
      }
    }
    return modules;
  }

  test("draws exactly the dark modules, each once", () => {
    for (const length of [5, 20, 40]) {
      const modules = encodeQr(lower(length));
      expect(show(drawn(pathOf(modules), modules.length))).toBe(show(modules));
    }
  });

  test("draws a row's dark modules as runs, so it has far fewer parts than modules", () => {
    const modules = encodeQr(ADDRESS);
    const dark = modules.flat().filter(Boolean).length;
    const runs = pathOf(modules).split("M").length - 1;
    expect(dark).toBeGreaterThan(300);
    expect(runs).toBeLessThan(dark * 0.6);
  });

  test("is empty for a code with no dark module, and one run for a full row", () => {
    expect(
      pathOf([
        [false, false],
        [false, false],
      ]),
    ).toBe("");
    expect(pathOf([[true, true, true]])).toBe("M0 0h3v1H0z");
    expect(pathOf([[true, false, true]])).toBe("M0 0h1v1H0zM2 0h1v1H2z");
  });
});
