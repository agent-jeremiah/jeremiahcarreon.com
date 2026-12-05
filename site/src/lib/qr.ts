// Draws a QR code, the square kind of barcode a phone's camera reads.
//
// It knows the small part of the standard this site needs: text as bytes,
// the error correction level named M, and the three smallest sizes. That
// holds 42 characters, which is enough for an address on this site.
//
// How a QR code is put together, in the order the code below does it:
//
// 1. The text becomes a row of bits: what kind of data it is, how many
//    bytes, the bytes, and padding up to the size's capacity.
// 2. Error correction bytes are worked out from those and added. With
//    them a reader can mend a code that is partly dirty or torn.
// 3. The fixed patterns are drawn: three corner squares for a reader to
//    find, a small one to keep it straight, and two dotted lines to count
//    by.
// 4. The bits are laid into the cells that are left, in a zigzag from the
//    bottom right corner.
// 5. One of eight masks flips some of those cells, so the code has no
//    large blank areas and nothing that looks like a corner square. The
//    mask with the lowest penalty by the standard's four rules is used.
// 6. Fifteen bits that name the level and the mask are written twice,
//    next to the corner squares.

/** Blank modules a reader needs on every side of the code. */
export const QR_QUIET_MODULES = 4;

/** A QR code as rows of modules. True is a dark module. */
export type QrModules = boolean[][];

// For each size: how many bytes of data it holds at level M, and how many
// error correction bytes go with them. Each is one block.
const SIZES = [
  { version: 1, data: 16, correction: 10 },
  { version: 2, data: 28, correction: 16 },
  { version: 3, data: 44, correction: 26 },
];

/** The most characters a code from this encoder can hold. */
export const QR_MOST_CHARACTERS = 42;

/** The text's bytes. Refuses what this encoder can't hold. */
function bytesOf(text: string): number[] {
  if (text === "") throw new Error("There is no text to draw.");
  const bytes = Array.from(text, (character) => {
    const code = character.codePointAt(0) ?? 0;
    if (code < 32 || code > 126) {
      throw new Error("The text holds a character this QR code can't draw.");
    }
    return code;
  });
  if (bytes.length > QR_MOST_CHARACTERS) {
    throw new Error(
      `The text is ${String(bytes.length)} characters long. This QR code holds ${String(QR_MOST_CHARACTERS)}.`,
    );
  }
  return bytes;
}

// Arithmetic on bytes the way the standard's error correction needs it.
// Adding is exclusive or. Multiplying is done bit by bit, and a product
// that outgrows a byte is brought back with the standard's own number.
function multiply(a: number, b: number): number {
  let product = 0;
  for (let bit = 7; bit >= 0; bit -= 1) {
    product = (product << 1) ^ ((product >>> 7) * 0x11d);
    product ^= ((b >>> bit) & 1) * a;
  }
  return product;
}

/** The error correction bytes for a block of data. */
function correctionFor(data: number[], count: number): number[] {
  // The divisor: the product of (x - 2^i) for i from 0 up to the count.
  const divisor = Array<number>(count).fill(0);
  divisor[count - 1] = 1;
  let root = 1;
  for (let i = 0; i < count; i += 1) {
    for (let j = 0; j < count; j += 1) {
      divisor[j] = multiply(divisor[j], root);
      if (j + 1 < count) divisor[j] ^= divisor[j + 1];
    }
    root = multiply(root, 2);
  }
  // The remainder of the data divided by it.
  const remainder = Array<number>(count).fill(0);
  for (const byte of data) {
    const factor = byte ^ remainder[0];
    remainder.shift();
    remainder.push(0);
    for (let i = 0; i < count; i += 1) {
      remainder[i] ^= multiply(divisor[i], factor);
    }
  }
  return remainder;
}

/** The data bytes for a text: its kind, its length, its bytes, and padding. */
function dataFor(bytes: number[], capacity: number): number[] {
  const bits: number[] = [];
  const add = (value: number, length: number) => {
    for (let bit = length - 1; bit >= 0; bit -= 1) {
      bits.push((value >>> bit) & 1);
    }
  };
  add(0b0100, 4); // The data is bytes.
  add(bytes.length, 8);
  for (const byte of bytes) add(byte, 8);
  // An end mark of up to four zeros, then zeros to the end of the byte.
  // With bytes and an eight-bit length, the end mark always lands on a
  // whole byte, so the second line adds nothing here. Both are kept
  // because the standard names both.
  add(0, Math.min(4, capacity * 8 - bits.length));
  add(0, (8 - (bits.length % 8)) % 8);
  const data: number[] = [];
  for (let at = 0; at < bits.length; at += 8) {
    data.push(Number.parseInt(bits.slice(at, at + 8).join(""), 2));
  }
  // The standard's two filler bytes, in turn, up to the capacity.
  for (let filler = 0xec; data.length < capacity; filler ^= 0xec ^ 0x11) {
    data.push(filler);
  }
  return data;
}

// Whether a mask flips the module in a given column and row.
const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** How many masks the standard has. */
export const QR_MASKS = MASKS.length;

/** The code for a text with one given mask. encodeQr picks the mask. */
export function drawQr(text: string, mask: number): QrModules {
  if (!Number.isInteger(mask) || mask < 0 || mask >= MASKS.length) {
    throw new Error("A QR code has eight masks, numbered 0 to 7.");
  }
  const bytes = bytesOf(text);
  // The smallest size that holds the bytes with their four bits of kind
  // and eight bits of length.
  const fit = SIZES.find((size) => bytes.length * 8 + 12 <= size.data * 8);
  if (fit === undefined) throw new Error("No size holds this text.");
  const data = dataFor(bytes, fit.data);
  const codewords = [...data, ...correctionFor(data, fit.correction)];

  const size = 17 + 4 * fit.version;
  const dark: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false),
  );
  const fixed: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false),
  );
  const set = (x: number, y: number, isDark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    dark[y][x] = isDark;
    fixed[y][x] = true;
  };

  // The two dotted lines, between the corner squares.
  for (let at = 0; at < size; at += 1) {
    set(6, at, at % 2 === 0);
    set(at, 6, at % 2 === 0);
  }
  // The three corner squares, each with a light edge around it.
  for (const [left, top] of [
    [0, 0],
    [size - 7, 0],
    [0, size - 7],
  ]) {
    for (let dy = -1; dy <= 7; dy += 1) {
      for (let dx = -1; dx <= 7; dx += 1) {
        // Rings by distance from the square's middle: dark, light, dark.
        const ring = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
        set(left + dx, top + dy, ring !== 2 && ring !== 4);
      }
    }
  }
  // The small square that keeps a reader straight. The smallest size has none.
  if (fit.version >= 2) {
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        set(
          size - 7 + dx,
          size - 7 + dy,
          Math.max(Math.abs(dx), Math.abs(dy)) !== 1,
        );
      }
    }
  }

  // The fifteen bits that name the level and the mask. Level M is 00.
  // Ten check bits follow the five, and the whole is flipped with the
  // standard's pattern so it is never all light.
  let check = mask;
  for (let i = 0; i < 10; i += 1) {
    check = (check << 1) ^ ((check >>> 9) * 0x537);
  }
  const format = ((mask << 10) | check) ^ 0x5412;
  const bit = (at: number) => ((format >>> at) & 1) === 1;
  // Once around the top left corner square.
  for (let at = 0; at <= 5; at += 1) set(8, at, bit(at));
  set(8, 7, bit(6));
  set(8, 8, bit(7));
  set(7, 8, bit(8));
  for (let at = 9; at < 15; at += 1) set(14 - at, 8, bit(at));
  // And once more, split between the other two.
  for (let at = 0; at < 8; at += 1) set(size - 1 - at, 8, bit(at));
  for (let at = 8; at < 15; at += 1) set(8, size - 15 + at, bit(at));
  // One module that is always dark.
  set(8, size - 8, true);

  // The data, in a zigzag: two columns at a time from the right, up and
  // then down, right cell before left. The column of the dotted line is
  // stepped over. Cells past the last bit stay light.
  let at = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step += 1) {
      for (let side = 0; side < 2; side += 1) {
        const x = right - side;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - step : step;
        if (fixed[y][x]) continue;
        const isDark =
          at < codewords.length * 8 &&
          ((codewords[at >>> 3] >>> (7 - (at & 7))) & 1) === 1;
        at += 1;
        dark[y][x] = isDark !== MASKS[mask](x, y);
      }
    }
  }
  return dark;
}

// The standard's four rules for how hard a code is to read. Each adds to
// a penalty. A reader copes with any mask, so these only pick the best.
function penaltyOf(modules: QrModules): number {
  const size = modules.length;
  let penalty = 0;
  const lines = [
    ...modules,
    ...modules.map((_, x) => modules.map((row) => row[x])),
  ];
  for (const line of lines) {
    // Rule 1: five or more modules of one color in a row.
    let run = 1;
    for (let at = 1; at <= size; at += 1) {
      if (at < size && line[at] === line[at - 1]) {
        run += 1;
        continue;
      }
      if (run >= 5) penalty += run - 2;
      run = 1;
    }
    // Rule 3: a run that looks like a corner square seen edge on, with
    // four light modules before it or after it. The edge of the code
    // counts as light.
    const text = `0000${line.map((module) => (module ? "1" : "0")).join("")}0000`;
    for (let at = 0; at + 11 <= text.length; at += 1) {
      const part = text.slice(at, at + 11);
      if (part === "10111010000" || part === "00001011101") penalty += 40;
    }
  }
  // Rule 2: a block of two by two modules of one color.
  for (let y = 0; y + 1 < size; y += 1) {
    for (let x = 0; x + 1 < size; x += 1) {
      const color = modules[y][x];
      if (
        color === modules[y][x + 1] &&
        color === modules[y + 1][x] &&
        color === modules[y + 1][x + 1]
      ) {
        penalty += 3;
      }
    }
  }
  // Rule 4: far from half dark and half light.
  const darkCount = modules.flat().filter(Boolean).length;
  const percent = (darkCount * 100) / (size * size);
  penalty += Math.floor(Math.abs(percent - 50) / 5) * 10;
  return penalty;
}

/** The QR code for a text, with the mask the standard's rules pick. */
export function encodeQr(text: string): QrModules {
  let best: QrModules | undefined;
  let lowest = Infinity;
  for (let mask = 0; mask < MASKS.length; mask += 1) {
    const modules = drawQr(text, mask);
    const penalty = penaltyOf(modules);
    // The first of two equal masks is kept.
    if (penalty < lowest) {
      lowest = penalty;
      best = modules;
    }
  }
  if (best === undefined) throw new Error("No mask could be drawn.");
  return best;
}

/**
 * The dark modules as one SVG path, with each module one unit square. A
 * row's dark modules are drawn as runs, so the path stays short.
 */
export function pathOf(modules: QrModules): string {
  const parts: string[] = [];
  modules.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (!row[x]) continue;
      let end = x;
      while (end + 1 < row.length && row[end + 1]) end += 1;
      parts.push(
        `M${String(x)} ${String(y)}h${String(end - x + 1)}v1H${String(x)}z`,
      );
      x = end;
    }
  });
  return parts.join("");
}
