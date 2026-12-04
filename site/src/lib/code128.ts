// Draws a Code 128 barcode, using the standard's code set B. That set
// holds every printable ASCII character, which covers a commit ID.

/** Blank modules a reader needs on each side of the bars. */
export const QUIET_MODULES = 10;

// The standard's table. Each entry is one character: three bars and three
// spaces, as widths in modules, starting with a bar. Each adds up to 11.
// Entry n draws the character with value n. In code set B, a character's
// value is its ASCII code minus 32.
// prettier-ignore
const PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213",
  "122312", "132212", "221213", "221312", "231212", "112232", "122132",
  "122231", "113222", "123122", "123221", "223211", "221132", "221231",
  "213212", "223112", "312131", "311222", "321122", "321221", "312212",
  "322112", "322211", "212123", "212321", "232121", "111323", "131123",
  "131321", "112313", "132113", "132311", "211313", "231113", "231311",
  "112133", "112331", "132131", "113123", "113321", "133121", "313121",
  "211331", "231131", "213113", "213311", "213131", "311123", "311321",
  "331121", "312113", "312311", "332111", "314111", "221411", "431111",
  "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114",
  "413111", "241112", "134111", "111242", "121142", "121241", "114212",
  "124112", "124211", "411212", "421112", "421211", "212141", "214121",
  "412121", "111143", "111341", "131141", "114113", "114311", "411113",
  "411311", "113141", "114131", "311141", "411131",
];

const START_B_VALUE = 104;
const START_B = "211214";
const STOP = "2331112";

/** The values of a text's characters. Refuses what code set B can't hold. */
function valuesOf(text: string): number[] {
  if (text === "") throw new Error("There is no text to draw.");
  return Array.from(text, (character) => {
    const code = character.codePointAt(0) ?? 0;
    if (code < 32 || code > 126) {
      throw new Error("The text holds a character a barcode can't draw.");
    }
    return code - 32;
  });
}

/**
 * The value of the check character for a text: the start value, plus each
 * character's value times its position, as the remainder after 103.
 */
export function checkValue(text: string): number {
  const weighted = valuesOf(text).reduce(
    (sum, value, index) => sum + value * (index + 1),
    START_B_VALUE,
  );
  return weighted % 103;
}

/** Turns widths like "211214" into modules like "11010010000". */
function modulesOf(widths: string): string {
  return Array.from(widths, (width, index) =>
    (index % 2 === 0 ? "1" : "0").repeat(Number(width)),
  ).join("");
}

/** The barcode as a row of modules: "1" is dark and "0" is light. */
export function encodeCode128(text: string): string {
  const characters = [...valuesOf(text), checkValue(text)].map((value) => {
    const pattern = PATTERNS.at(value);
    if (pattern === undefined) throw new Error("No pattern for this value.");
    return pattern;
  });
  return [START_B, ...characters, STOP].map(modulesOf).join("");
}

/** The dark runs in a row of modules. */
export function barsOf(modules: string): { at: number; width: number }[] {
  return [...modules.matchAll(/1+/g)].map((run) => ({
    at: run.index,
    width: run[0].length,
  }));
}
