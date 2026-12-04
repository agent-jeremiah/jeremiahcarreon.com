/** Blank modules a reader needs on each side of the bars. */
export const QUIET_MODULES = 10;

/** The value of the check character for a text. */
export function checkValue(text: string): number {
  void text;
  return -1;
}

/** The barcode as a row of modules: "1" is dark and "0" is light. */
export function encodeCode128(text: string): string {
  void text;
  return "";
}

/** The dark runs in a row of modules. */
export function barsOf(modules: string): { at: number; width: number }[] {
  void modules;
  return [];
}
